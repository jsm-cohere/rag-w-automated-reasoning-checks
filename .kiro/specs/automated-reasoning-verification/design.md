# Design Document: Automated Reasoning Verification Pipeline

## Overview

This design replaces the existing LLM-as-judge verification in the DefTech RAG Assistant with a two-phase automated reasoning pipeline. The pipeline separates concerns into an offline policy authoring step and a runtime verification step:

1. **Offline (one-time):** A tsx-based CLI script uses Cohere Command to extract typed variables and business rules from source documents, producing a versioned `PolicyFile` JSON artifact for human review.
2. **Runtime (per query):** The `verify()` function translates the generated answer into variable assignments via multiple Cohere Command calls (for confidence), then passes the agreed assignments to the Z3 SMT solver for deterministic formal verification. Only the answer text is sent to the translation model — source chunks are deliberately excluded to avoid false positives from chunk content.

The result is a structured verdict — `VALID`, `INVALID`, or `LOW_CONFIDENCE` — with supporting/contradicting rule references, counterexample text, and raw assignments for frontend display.

### Key Design Decisions

- **Backward compatibility:** The existing `verify()` signature is preserved with an optional `PolicyFile` parameter. When absent, the LLM-as-judge fallback runs unchanged.
- **Deterministic core:** The SMT validation step uses Z3 exclusively — no LLM involvement — ensuring identical results for identical inputs.
- **Multi-run confidence:** The translation step runs Cohere Command multiple times (default: 3) and computes agreement to filter out hallucinated assignments before they reach Z3.
- **Answer-only translation:** The translation prompt receives only the generated answer, not the source chunks. This was a deliberate change from the original design to avoid false positives where the model would extract facts from chunk metadata rather than the answer itself.
- **Per-rule checking:** The SMT validator checks each rule individually against the base constraints, rather than asserting all rules at once. Rules whose variables have no assignments are skipped.
- **Browser-side Z3:** Z3 is loaded in the browser via dynamic script tag from `/z3-built.js` (copied to `public/`), with a `global` polyfill for browser compatibility. CORS headers are required for SharedArrayBuffer.
- **Lowered confidence threshold:** The default confidence threshold is 0.3 (lowered from 0.7) for demo reliability, since the multi-run agreement algorithm can produce low scores even with correct extractions.
- **Variable descriptions:** The `Variable` interface includes an optional `description` field for human-readable display in the UI's extracted facts section.
- **String-encoded values:** All values in the Cohere JSON schema are encoded as strings, then coerced back to correct types after parsing, because Cohere's structured output requires concrete types.

## Architecture

```mermaid
flowchart TD
    subgraph Offline["Offline: Policy Authoring"]
        SRC["Source Documents"] --> CLI["scripts/author-policy.ts"]
        CLI -->|"Cohere command-a-03-2025"| DRAFT["Draft PolicyFile JSON"]
        DRAFT -->|Human Review| FROZEN["public/policy.json (frozen)"]
    end

    subgraph Runtime["Runtime: Per-Query Verification"]
        ANS["Generated Answer"] --> TRANS["translator.ts"]
        FROZEN --> TRANS
        TRANS -->|"Cohere command-a-03-2025 ×3 runs"| CONF{"Confidence ≥ 0.3?"}
        CONF -->|No| LC["LOW_CONFIDENCE verdict"]
        CONF -->|Yes| SMT["smtValidator.ts"]
        FROZEN --> SMT
        SMT -->|"Z3 WASM (per-rule)"| VERDICT["VALID / INVALID verdict"]
    end

    subgraph Integration["verify() Function"]
        VERIFY["verify(answer, chunks, apiKey, policy?)"]
        VERIFY -->|policy provided| Runtime
        VERIFY -->|no policy / Z3 fails| LLM["Existing LLM-as-Judge"]
    end

    subgraph Frontend["Frontend Display"]
        VERDICT --> MAP["mapSMTResultToVerificationResult()"]
        LC --> MAP
        MAP --> DM["DetailModal.tsx"]
        MAP --> HT["HoverTooltip.tsx"]
        MAP --> CI["ConfidenceIcon.tsx"]
    end
```

### Module Layout

```
src/
├── shared/
│   ├── types.ts              # Extended with verdict, policyUsed, rawAssignments fields
│   └── policySchema.ts       # Variable, Rule, PolicyFile, VerificationInput, SMTResult interfaces
│                              # PolicyValidationError, ExpressionParseError classes
│                              # validatePolicyFile() function
├── rag/
│   ├── verifier.ts           # Optional PolicyFile param, routing logic, SMTResult→VerificationResult mapping
│   ├── translator.ts         # Answer-only LLM translation, multi-run agreement, type coercion
│   └── smtValidator.ts       # Z3 browser loading, per-rule checking, recursive-descent parser
├── components/
│   ├── DetailModal.tsx        # Verdict badge, rule checklist, counterexample, extracted facts
│   └── HoverTooltip.tsx       # Verdict + rule counts for automated reasoning path
├── i18n/
│   └── translations.ts       # Full EN/FR translations for all automated reasoning strings
scripts/
└── author-policy.ts          # tsx-based CLI for policy authoring
public/
├── policy.json               # Frozen policy file (5 variables, 5 rules)
├── z3-built.js               # Z3 WASM loader (copied from node_modules)
└── z3-built.wasm             # Z3 WASM binary (copied from node_modules)
```

## Components and Interfaces

### 1. Policy Schema (`src/shared/policySchema.ts`)

This module defines the core type system shared by the CLI, translator, and SMT validator.

```typescript
/** A typed variable extracted from source documents. */
export interface Variable {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'enum';
  enumValues?: string[];
  description?: string;  // Human-readable description for UI display
}

/** A logical constraint over one or more variables. */
export interface Rule {
  id: string;
  description: string;
  expression: string; // e.g. "networkReadinessLevelCount == 4"
  variables: string[]; // Variable names referenced by this rule
}

/** A versioned, human-reviewable policy file. */
export interface PolicyFile {
  version: string;
  description: string;
  variables: Variable[];
  rules: Rule[];
}

/** A single variable assignment (key-value pair). */
export interface Assignment {
  variableName: string;
  value: string | number | boolean;
}

/** Structured input for the SMT validator. */
export interface VerificationInput {
  premises: Assignment[];  // Always empty in current implementation
  claims: Assignment[];    // Assertions extracted from the generated answer
}

/** The verdict type. */
export type VerificationVerdict = 'VALID' | 'INVALID' | 'LOW_CONFIDENCE';

/** Result from the SMT validator (or early LOW_CONFIDENCE exit). */
export interface SMTResult {
  verdict: VerificationVerdict;
  confidenceScore: number;
  supportingRules: string[];
  contradictingRules: string[];
  counterexample?: string;
  rawAssignments: VerificationInput;
}
```

**Validation:** The `validatePolicyFile(json: unknown): PolicyFile` function validates:
- All required fields are present
- Each variable has a valid `type` value
- Each rule's `variables` array references only defined variable names
- `enumValues` is non-empty when `type` is `"enum"`
- Throws `PolicyValidationError` with an array of descriptive issue strings

### 2. Policy Authoring CLI (`scripts/author-policy.ts`)

Executable via `tsx scripts/author-policy.ts`.

```typescript
export async function authorPolicy(
  sourceText: string,
  apiKey: string
): Promise<PolicyFile>
```

- Reads source text from a file argument or stdin
- Calls Cohere Command (`command-a-03-2025`) with `responseFormat: { type: 'json_object' }` and a JSON schema matching the `PolicyFile` interface
- Validates the response via `validatePolicyFile()`
- Overrides version to `"0.1.0-draft"`
- Writes to `--output` path or stdout
- Exits with non-zero code on validation failure

### 3. Translation Step (`src/rag/translator.ts`)

```typescript
export interface TranslationConfig {
  runs: number;                // default: 3
  confidenceThreshold: number; // default: 0.3
}

export async function translate(
  answer: string,
  chunks: ScoredChunk[],  // accepted but NOT used in the prompt
  policy: PolicyFile,
  apiKey: string,
  config?: Partial<TranslationConfig>
): Promise<SMTResult | VerificationInput>
```

**Key implementation details:**

- **Answer-only prompt:** Only the generated answer is sent to Cohere Command. The `chunks` parameter is accepted for API compatibility but is not included in the prompt. This avoids false positives where the model extracts facts from chunk metadata.
- **Premises always empty:** The prompt instructs the model to leave premises empty and only extract claims from the answer.
- **String-encoded values:** All values in the JSON schema are typed as strings. After parsing, values are coerced back to correct types via `coerceValue()` based on the variable's declared type in the policy.
- **Deduplication:** Each variable name appears at most once in the output via `deduplicateAssignments()`.
- **Multilingual support:** The prompt tells the model to match meaning regardless of language.
- **Schema filtering:** `filterToSchema()` discards any variable names not present in the policy and logs warnings.

**Multi-run agreement algorithm:**
1. Execute `N` independent Cohere Command calls in parallel, each producing a `VerificationInput`.
2. For each unique `(category, variableName, value)` tuple across all runs, count occurrences (avoiding double-counting within a single run).
3. Compute `confidenceScore = (# of assignments with majority agreement > N/2) / (total unique assignments)`.
4. If `confidenceScore < 0.3` (default threshold), return `SMTResult` with `verdict: 'LOW_CONFIDENCE'`.
5. If fewer than 2 runs succeed, return `LOW_CONFIDENCE` with `confidenceScore: 0`.
6. Otherwise, build the agreed `VerificationInput` by selecting majority-vote values.

### 4. SMT Validator (`src/rag/smtValidator.ts`)

```typescript
export async function validateSMT(
  input: VerificationInput,
  policy: PolicyFile
): Promise<SMTResult>
```

**Z3 browser loading:**
1. Polyfill `global` for browser environments: `globalThis.global = globalThis`
2. Check if `initZ3` is already available on `globalThis`
3. If not, dynamically create a `<script>` tag loading `/z3-built.js` from `public/`
4. Import `init` from `z3-solver` and call it to get the Z3 `Context`

**Z3 encoding strategy:**
1. **Declare variables:** For each `Variable` in the policy:
   - `boolean` → `Bool.const(name)`
   - `number` → `Int.const(name)`
   - `string` / `enum` → `Int.const(name)` with enum values mapped to integer constants (0, 1, 2, ...)
2. **Build base constraints:** For each premise and claim assignment, add an equality constraint (`variable == value`)
3. **Per-rule checking:** For each rule in the policy:
   - Skip if none of the rule's referenced variables have assignments
   - Create a fresh `Solver` with base constraints + enum range constraints
   - Parse the rule expression and add it
   - Call `solver.check()`: `sat` → supporting, `unsat` → contradicting
4. **Result:** If no contradicting rules → `VALID`; otherwise → `INVALID` with counterexample listing contradicting rule descriptions

**Expression parser:** A recursive-descent parser converts rule expression strings into Z3 AST nodes. Operator precedence (lowest to highest): `=>`, `||`, `&&`, comparisons (`==`, `!=`, `>`, `<`, `>=`, `<=`), `!` (unary), atoms. Malformed expressions throw `ExpressionParseError` with rule ID, expression, position, and expected token.

### 5. Extended `verify()` Function (`src/rag/verifier.ts`)

```typescript
export async function verify(
  answer: string,
  chunks: ScoredChunk[],
  apiKey: string,
  policy?: PolicyFile  // Optional — triggers automated reasoning when provided
): Promise<VerificationResult>
```

**Routing logic:**
- If `policy` is provided:
  1. Call `translate(answer, chunks, policy, apiKey)`.
  2. If translation returns `SMTResult` with `LOW_CONFIDENCE`, map to `VerificationResult` and return.
  3. Otherwise, call `validateSMT(input, policy)`.
  4. Map `SMTResult` fields onto the extended `VerificationResult` via `mapSMTResultToVerificationResult()`.
  5. Also compute the existing grounding fields (`groundingScore`, `groundingQuality`, `chunkScores`) for backward compatibility.
- If `policy` is not provided, or Z3 init fails:
  - Execute the existing LLM-as-judge logic unchanged.

**`classifyConfidenceLevel` logic:**
- When `result.verdict` is present: `VALID` → `green`, `INVALID` → `red`, `LOW_CONFIDENCE` → `orange`
- Legacy path: based on error/inaccuracy counts and grounding quality

**SMTResult → VerificationResult mapping:**

| SMT Verdict      | `confidenceLevel` | `groundingQuality` | `errors`                          | `inaccuracies` |
|-------------------|--------------------|---------------------|-----------------------------------|-----------------|
| `VALID`           | `green`            | `strong`            | `[]`                              | `[]`            |
| `INVALID`         | `red`              | `weak`              | One entry per contradicting rule  | `[]`            |
| `LOW_CONFIDENCE`  | `orange`           | `moderate`          | `[]`                              | `[]`            |

The `policyUsed` field is populated with the policy description, rule summaries, and variable summaries (including descriptions) for UI display.

### 6. Frontend Components

#### DetailModal.tsx

Displays the full verification details in a focus-trapping dialog:

- **Verdict badge:** Colored by verdict — VALID (green), INVALID (red), LOW_CONFIDENCE (orange)
- **Confidence %:** Only shown for LOW_CONFIDENCE (Z3 results are mathematically certain)
- **Explanation text:** Different text for each verdict type explaining what happened
- **Policy rules checklist:** Shows evaluated rules with ✓ (green border) for supporting and ✗ (red border) for contradicting. Skipped rules (whose variables had no assignments) are hidden.
- **Counterexample:** Shown for INVALID verdicts in a red-bordered box
- **Extracted facts (collapsible):** Shows claims from the answer with human-readable variable descriptions from the policy. Toggled via a button.
- **Legacy sections:** Errors, inaccuracies, and source grounding scores are still shown below

#### HoverTooltip.tsx

Shows a summary on hover over the confidence icon:

- **Automated reasoning path:** Verdict label + rule counts (supporting/contradicting)
- **Legacy path:** Error/inaccuracy counts + grounding quality

#### App.tsx

- Loads `policy.json` from `public/` via `fetch('/policy.json')` on startup
- Passes `policy ?? undefined` to `verify()` in the async verification call
- Falls back gracefully if `policy.json` is not found (sets `policy` to `null`)

### 7. I18n

Full EN/FR translations for all automated reasoning UI strings in `src/i18n/translations.ts`:
- `automatedReasoning`, `verdict`, `verdictValid`, `verdictInvalid`, `verdictLowConfidence`
- `confidenceScoreLabel`, `supportingRules`, `contradictingRules`, `counterexample`
- `lowConfidenceExplanation`, `validExplanation`, `invalidExplanation`
- `policyRulesChecked`, `extractedFacts`, `factsFromSources`, `claimsFromAnswer`

## Data Models

### Extended `VerificationResult` (backward-compatible)

```typescript
export interface VerificationResult {
  // Existing fields (always populated)
  errors: VerificationIssue[];
  inaccuracies: VerificationIssue[];
  groundingScore: number;
  groundingQuality: GroundingQuality;
  chunkScores: ChunkScore[];
  confidenceLevel: ConfidenceLevel;

  // NEW optional fields (populated when PolicyFile is used)
  verdict?: 'VALID' | 'INVALID' | 'LOW_CONFIDENCE';
  confidenceScore?: number;
  supportingRules?: string[];
  contradictingRules?: string[];
  counterexample?: string;
  rawAssignments?: {
    premises: { variableName: string; value: string | number | boolean }[];
    claims: { variableName: string; value: string | number | boolean }[];
  };
  policyUsed?: {
    description: string;
    rules: { id: string; description: string }[];
    variables: { name: string; description?: string }[];
  };
}
```

### PolicyFile JSON (actual frozen policy)

```json
{
  "version": "1.0.0",
  "description": "DefTech Field Communications & Contingency Policy",
  "variables": [
    { "name": "networkReadinessLevelCount", "type": "number", "description": "Number of network readiness levels defined" },
    { "name": "nrl4RequiresFallback", "type": "boolean", "description": "Whether NRL-4 (Denied) requires fallback procedures" },
    { "name": "nrl3RequiresPriorityTraffic", "type": "boolean", "description": "Whether NRL-3 (Degraded) requires priority-only traffic" },
    { "name": "planningStageCount", "type": "number", "description": "Number of stages in the planning cycle" },
    { "name": "branchCount", "type": "number", "description": "Number of contingency branches produced" }
  ],
  "rules": [
    { "id": "R1", "description": "There are exactly 4 network readiness levels", "expression": "networkReadinessLevelCount == 4", "variables": ["networkReadinessLevelCount"] },
    { "id": "R2", "description": "NRL-4 (Denied) requires analog fallback or offline procedures", "expression": "nrl4RequiresFallback", "variables": ["nrl4RequiresFallback"] },
    { "id": "R3", "description": "NRL-3 (Degraded) requires priority-only traffic", "expression": "nrl3RequiresPriorityTraffic", "variables": ["nrl3RequiresPriorityTraffic"] },
    { "id": "R4", "description": "Planning cycle has exactly 5 stages", "expression": "planningStageCount == 5", "variables": ["planningStageCount"] },
    { "id": "R5", "description": "Planning teams should produce exactly 3 branches", "expression": "branchCount == 3", "variables": ["branchCount"] }
  ]
}
```

## Correctness Properties

### Property 1: PolicyFile validation rejects malformed input

*For any* JSON object that violates the PolicyFile schema (missing required fields, invalid variable types, rule references to undefined variables), the validation function SHALL reject it with a descriptive error and never produce a PolicyFile instance.

**Validates: Requirements 1.5, 1.6, 2.6**

### Property 2: Confidence score is bounded and reflects agreement

*For any* array of VerificationInput objects produced by N translation runs, the computed confidence score SHALL always be a number in the range [0.0, 1.0], and SHALL equal the ratio of assignments with majority agreement to total unique assignments.

**Validates: Requirements 3.3, 5.2**

### Property 3: Below-threshold confidence produces LOW_CONFIDENCE

*For any* set of translation runs whose computed confidence score is strictly below the configured threshold (0.3), the pipeline SHALL return a verdict of LOW_CONFIDENCE with empty supportingRules and contradictingRules arrays, without invoking the SMT validator.

**Validates: Requirements 3.4, 5.7**

### Property 4: Majority-vote selection is correct

*For any* array of VerificationInput objects from N runs where confidence meets the threshold, the agreed VerificationInput SHALL contain only variable assignments whose values appeared in a strict majority (> N/2) of runs, and no other assignments.

**Validates: Requirements 3.5**

### Property 5: VerificationInput conforms to policy schema after filtering

*For any* PolicyFile and any raw VerificationInput (possibly containing variable names not in the policy), after the filtering step, every assignment key in both premises and claims SHALL match a Variable name in the PolicyFile. No extra variable names SHALL remain.

**Validates: Requirements 3.6, 3.7**

### Property 6: Consistent inputs produce VALID verdict with supporting rules

*For any* PolicyFile and VerificationInput where all claims and rules are mutually satisfiable, the SMT validator SHALL return a verdict of VALID with a non-empty supportingRules array containing IDs of rules that were satisfied.

**Validates: Requirements 4.4, 5.3**

### Property 7: Contradictory inputs produce INVALID verdict with counterexample

*For any* PolicyFile and VerificationInput where the claims contradict at least one rule, the SMT validator SHALL return a verdict of INVALID with a non-empty contradictingRules array and a non-empty counterexample string.

**Validates: Requirements 4.5, 5.4, 5.5**

### Property 8: SMT validator determinism

*For any* valid VerificationInput and PolicyFile, invoking the SMT validator twice with identical inputs SHALL produce identical SMTResult objects (same verdict, same rule arrays, same counterexample).

**Validates: Requirements 4.6, 7.5**

### Property 9: Malformed rule expressions produce descriptive errors

*For any* PolicyFile containing a rule whose expression string is not a valid logical expression (random strings, incomplete operators, unbalanced parentheses), the SMT validator SHALL throw an ExpressionParseError whose message identifies the malformed rule by its ID.

**Validates: Requirements 4.8**

### Property 10: Result structure invariants across all verdicts

*For any* VerificationResult produced by the verify function (with or without a PolicyFile), the existing fields `errors`, `inaccuracies`, `groundingScore`, `groundingQuality`, `chunkScores`, and `confidenceLevel` SHALL always be populated. When a PolicyFile is used, the `rawAssignments` and `policyUsed` fields SHALL also be present. When the verdict is LOW_CONFIDENCE, `supportingRules` and `contradictingRules` SHALL be empty arrays.

**Validates: Requirements 5.6, 5.7, 5.8, 6.6**

## Error Handling

### Expression Parsing Errors

```typescript
export class ExpressionParseError extends Error {
  constructor(
    public readonly ruleId: string,
    public readonly expression: string,
    public readonly position: number,
    public readonly expected: string
  ) {
    super(`Rule "${ruleId}": failed to parse expression at position ${position}. Expected ${expected}. Expression: "${expression}"`);
    this.name = 'ExpressionParseError';
  }
}
```

### Z3 Initialization Failure

If Z3 WASM loading fails (script load error, SharedArrayBuffer unavailable, etc.):
1. The error is caught in `verify()`.
2. A warning is logged: `"Z3 initialization failed, falling back to LLM-as-judge: <error message>"`.
3. The existing LLM-as-judge path executes as if no PolicyFile was provided.
4. The returned `VerificationResult` does not include the automated reasoning fields.

### Translation Step Errors

If any Cohere Command call in the translation step fails:
1. That run is excluded from the agreement computation.
2. If fewer than 2 successful runs remain, the pipeline returns `LOW_CONFIDENCE` with `confidenceScore: 0`.
3. Individual run failures are logged as warnings.

### PolicyFile Validation Errors

```typescript
export class PolicyValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid PolicyFile: ${issues.join('; ')}`);
    this.name = 'PolicyValidationError';
  }
}
```

### Graceful Degradation Chain

```
PolicyFile provided
  → Z3 init fails? → fallback to LLM-as-judge
  → Translation fails? → LOW_CONFIDENCE (confidenceScore: 0)
  → Confidence below 0.3? → LOW_CONFIDENCE (with actual score)
  → Expression parse error? → throw ExpressionParseError (caller handles)
  → Z3 per-rule check succeeds → VALID or INVALID

No PolicyFile provided
  → Existing LLM-as-judge path (unchanged)
```

## Testing Strategy

### Property-Based Tests (fast-check + Vitest)

The project uses `fast-check` and `vitest`. Property-based tests are in `src/test/`.

Each property test runs a minimum of **100 iterations** and is tagged with a comment referencing the design property.

**Test files:**
- `src/test/policyValidation.property.test.ts` — Property 1 (PolicyFile validation)
- `src/test/confidenceScore.property.test.ts` — Properties 2, 3, 4 (confidence computation, threshold, majority vote)
- `src/test/verificationInput.property.test.ts` — Property 5 (schema conformance after filtering)
- `src/test/smtValidator.property.test.ts` — Properties 6, 7, 8, 9 (SMT correctness, determinism, error handling)
- `src/test/smtValidator.basic.test.ts` — Example-based SMT tests
- `src/test/verifyFunction.property.test.ts` — Property 10 (result structure invariants)

**PBT library:** fast-check (already in devDependencies)
**Minimum iterations:** 100 per property

### Example-Based Unit Tests (Vitest)

- `src/test/smtValidator.basic.test.ts` — VALID, INVALID, and per-rule checking cases
- Integration tests for the full verify() pipeline with mocked translator + SMT

### Test Runner Configuration

Tests use the existing `vitest.config.ts` with `jsdom` environment. SMT validator tests may need a longer timeout due to Z3 WASM initialization:

```typescript
vi.setConfig({ testTimeout: 30_000 });
```
