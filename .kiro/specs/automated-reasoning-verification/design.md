# Design Document: Automated Reasoning Verification Pipeline

## Overview

This design replaces the existing LLM-as-judge verification in the DefTech RAG Assistant with a two-phase automated reasoning pipeline. The pipeline separates concerns into an offline policy authoring step and a runtime verification step:

1. **Offline (one-time):** A CLI script uses Cohere Command to extract typed variables and business rules from source documents, producing a versioned `PolicyFile` JSON artifact for human review.
2. **Runtime (per query):** The `verify()` function translates the generated answer and retrieved chunks into variable assignments via multiple Cohere Command calls (for confidence), then passes the agreed assignments to the Z3 SMT solver for deterministic formal verification.

The result is a structured verdict — `VALID`, `INVALID`, or `LOW_CONFIDENCE` — with supporting/contradicting rule references and raw assignments for frontend display.

### Key Design Decisions

- **Backward compatibility:** The existing `verify()` signature is preserved with an optional `PolicyFile` parameter. When absent, the LLM-as-judge fallback runs unchanged.
- **Deterministic core:** The SMT validation step uses Z3 exclusively — no LLM involvement — ensuring identical results for identical inputs.
- **Multi-run confidence:** The translation step runs Cohere Command multiple times (default: 3) and computes agreement to filter out hallucinated assignments before they reach Z3.
- **z3-solver npm:** The Z3 WASM bindings are used via the high-level TypeScript API (`Context`, `Solver`, `Int`, `Bool`, etc.), initialized with `init()` from `z3-solver`.

## Architecture

```mermaid
flowchart TD
    subgraph Offline["Offline: Policy Authoring"]
        SRC["Source Documents"] --> CLI["scripts/author-policy.ts"]
        CLI -->|Cohere Command| DRAFT["Draft PolicyFile JSON"]
        DRAFT -->|Human Review| FROZEN["Frozen PolicyFile"]
    end

    subgraph Runtime["Runtime: Per-Query Verification"]
        ANS["Generated Answer"] --> TRANS["Translation Step"]
        CHUNKS["Retrieved Chunks"] --> TRANS
        FROZEN --> TRANS
        TRANS -->|Cohere Command ×N| CONF{"Confidence ≥ threshold?"}
        CONF -->|No| LC["LOW_CONFIDENCE verdict"]
        CONF -->|Yes| SMT["SMT Validator"]
        FROZEN --> SMT
        SMT -->|Z3 Solver| VERDICT["VALID / INVALID verdict"]
    end

    subgraph Integration["verify() Function"]
        VERIFY["verify(answer, chunks, apiKey, policy?)"]
        VERIFY -->|policy provided| Runtime
        VERIFY -->|no policy| LLM["Existing LLM-as-Judge"]
    end
```

### Module Layout

```
src/
├── shared/
│   ├── types.ts              # Existing types (extended)
│   └── policySchema.ts       # NEW: Variable, Rule, PolicyFile, VerificationInput interfaces
├── rag/
│   ├── verifier.ts           # MODIFIED: optional PolicyFile param, routing logic
│   ├── translator.ts         # NEW: LLM-based variable assignment (Translation Step)
│   └── smtValidator.ts       # NEW: Z3-based formal verification (SMT Validator)
scripts/
└── author-policy.ts          # NEW: CLI for policy authoring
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
}

/** A logical constraint over one or more variables. */
export interface Rule {
  id: string;
  description: string;
  expression: string; // e.g. "temperature > 0 => state != 'frozen'"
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
  premises: Assignment[];  // Known facts from retrieved chunks
  claims: Assignment[];    // Assertions from the generated answer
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

### 2. Policy Authoring CLI (`scripts/author-policy.ts`)

Executable via `tsx scripts/author-policy.ts`.

```typescript
// Signature
async function authorPolicy(
  sourceText: string,
  apiKey: string
): Promise<PolicyFile>

// CLI entry point
// - Reads source text from stdin or a file argument
// - Calls Cohere Command with a structured prompt to extract variables and rules
// - Validates the response against the PolicyFile interface
// - Writes to --output path or stdout
// - Exits with non-zero code on validation failure
```

**Cohere prompt strategy:** The CLI sends the source text to Cohere Command with `responseFormat: { type: 'json_object' }` and a JSON schema matching the `PolicyFile` interface. The system prompt instructs the model to identify domain concepts as typed variables and express business rules as logical expressions referencing those variables.

**Validation:** After parsing the JSON response, the CLI validates:
- All required fields are present
- Each variable has a valid `type` value
- Each rule's `variables` array references only defined variable names
- If validation fails, a descriptive error is printed and the process exits with code 1

### 3. Translation Step (`src/rag/translator.ts`)

```typescript
export interface TranslationConfig {
  runs: number;           // default: 3
  confidenceThreshold: number; // default: 0.7
}

/**
 * Translates an answer + chunks into variable assignments against a policy.
 * Runs Cohere Command `config.runs` times and computes agreement.
 */
export async function translate(
  answer: string,
  chunks: ScoredChunk[],
  policy: PolicyFile,
  apiKey: string,
  config?: Partial<TranslationConfig>
): Promise<SMTResult | VerificationInput>
```

**Multi-run agreement algorithm:**
1. Execute `N` independent Cohere Command calls, each producing a `VerificationInput`.
2. For each variable assignment, count how many runs agree on the same value.
3. Compute `confidenceScore = (number of assignments with majority agreement) / (total unique assignments across all runs)`.
4. If `confidenceScore < threshold`, return an `SMTResult` with `verdict: 'LOW_CONFIDENCE'` immediately.
5. Otherwise, build the agreed `VerificationInput` by selecting majority-vote values.
6. Discard any variable names not present in the `PolicyFile` schema (log a warning).

**Cohere prompt strategy:** Each run sends the answer, chunk texts, and the policy's variable list to Cohere Command with `responseFormat: { type: 'json_object' }` and a schema matching `VerificationInput`. The system prompt instructs the model to:
- Identify facts from chunks as `premises`
- Identify assertions from the answer as `claims`
- Map each to a variable name and typed value from the policy schema

### 4. SMT Validator (`src/rag/smtValidator.ts`)

```typescript
/**
 * Deterministic formal verification using Z3.
 * No LLM calls. Identical inputs always produce identical outputs.
 */
export async function validateSMT(
  input: VerificationInput,
  policy: PolicyFile
): Promise<SMTResult>
```

**Z3 encoding strategy:**

1. **Initialize Z3:** Call `init()` from `z3-solver`, create a `Context`.
2. **Declare variables:** For each `Variable` in the policy:
   - `boolean` → `Bool.const(name)`
   - `number` → `Int.const(name)` (or `Real.const(name)` if needed)
   - `string` / `enum` → `Int.const(name)` with enum values mapped to integer constants
3. **Assert premises:** For each premise assignment, add an equality constraint (`variable == value`).
4. **Assert claims:** For each claim assignment, add an equality constraint.
5. **Assert rules:** Parse each rule's `expression` string into Z3 constraints. The expression language supports:
   - Comparisons: `>`, `<`, `>=`, `<=`, `==`, `!=`
   - Logical operators: `&&`, `||`, `!`, `=>`  (implication)
   - Variable references by name
   - Literal values (numbers, booleans, quoted strings/enum values)
6. **Check satisfiability:** Call `solver.check()`.
   - `sat` → `VALID`, extract supporting rule IDs (rules whose constraints were satisfied)
   - `unsat` → `INVALID`, extract contradicting rule IDs from the unsatisfiable core, derive counterexample string

**Expression parser:** A lightweight recursive-descent parser converts rule expression strings into Z3 AST nodes. Malformed expressions produce a descriptive error identifying the rule ID and the parse failure location.

**Determinism guarantee:** The function uses no randomness, no LLM calls, and no external I/O beyond Z3 WASM. Given identical `VerificationInput` and `PolicyFile`, the output is always identical.

### 5. Extended `verify()` Function (`src/rag/verifier.ts`)

```typescript
export async function verify(
  answer: string,
  chunks: ScoredChunk[],
  apiKey: string,
  policy?: PolicyFile  // NEW optional parameter
): Promise<VerificationResult>
```

**Routing logic:**
- If `policy` is provided:
  1. Call `translate(answer, chunks, policy, apiKey)`.
  2. If translation returns `SMTResult` with `LOW_CONFIDENCE`, populate result and return.
  3. Otherwise, call `validateSMT(input, policy)`.
  4. Map `SMTResult` fields onto the extended `VerificationResult`.
  5. Also compute the existing grounding fields (`groundingScore`, `groundingQuality`, `chunkScores`, `confidenceLevel`) for backward compatibility.
- If `policy` is not provided:
  - Execute the existing LLM-as-judge logic unchanged.

**Z3 initialization failure fallback:** If `z3-solver` fails to initialize (e.g., WASM loading error), catch the error, log it, and fall back to LLM-as-judge verification.

## Data Models

### Extended `VerificationResult` (backward-compatible)

The existing `VerificationResult` interface in `src/shared/types.ts` is extended with optional fields:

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
}
```

### Mapping from SMTResult to VerificationResult

| SMT Verdict      | `confidenceLevel` | `groundingQuality` | `errors`                          | `inaccuracies` |
|-------------------|--------------------|---------------------|-----------------------------------|-----------------|
| `VALID`           | `green`            | `strong`            | `[]`                              | `[]`            |
| `INVALID`         | `red`              | `weak`              | One entry per contradicting rule  | `[]`            |
| `LOW_CONFIDENCE`  | `orange`           | `moderate`          | `[]`                              | `[]`            |

### PolicyFile JSON Example

```json
{
  "version": "1.0.0",
  "description": "DefTech Field Communications Policy",
  "variables": [
    { "name": "commsMode", "type": "enum", "enumValues": ["radio", "satellite", "landline"] },
    { "name": "isEmergency", "type": "boolean" },
    { "name": "maxResponseMinutes", "type": "number" },
    { "name": "requiresEncryption", "type": "boolean" }
  ],
  "rules": [
    {
      "id": "R1",
      "description": "Emergency communications must use satellite",
      "expression": "isEmergency => commsMode == 'satellite'",
      "variables": ["isEmergency", "commsMode"]
    },
    {
      "id": "R2",
      "description": "Satellite communications require encryption",
      "expression": "commsMode == 'satellite' => requiresEncryption",
      "variables": ["commsMode", "requiresEncryption"]
    },
    {
      "id": "R3",
      "description": "Emergency response time must be under 15 minutes",
      "expression": "isEmergency => maxResponseMinutes <= 15",
      "variables": ["isEmergency", "maxResponseMinutes"]
    }
  ]
}
```


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: PolicyFile validation rejects malformed input

*For any* JSON object that violates the PolicyFile schema (missing required fields, invalid variable types, rule references to undefined variables), the validation function SHALL reject it with a descriptive error and never produce a PolicyFile instance.

**Validates: Requirements 2.6**

### Property 2: Confidence score is bounded and reflects agreement

*For any* array of VerificationInput objects produced by N translation runs, the computed confidence score SHALL always be a number in the range [0.0, 1.0], and SHALL equal the ratio of assignments with majority agreement to total unique assignments.

**Validates: Requirements 3.3, 5.2**

### Property 3: Below-threshold confidence produces LOW_CONFIDENCE

*For any* set of translation runs whose computed confidence score is strictly below the configured threshold, the pipeline SHALL return a verdict of LOW_CONFIDENCE with empty supportingRules and contradictingRules arrays, without invoking the SMT validator.

**Validates: Requirements 3.4, 5.7**

### Property 4: Majority-vote selection is correct

*For any* array of VerificationInput objects from N runs where confidence meets the threshold, the agreed VerificationInput SHALL contain only variable assignments whose values appeared in a strict majority (> N/2) of runs, and no other assignments.

**Validates: Requirements 3.5**

### Property 5: VerificationInput conforms to policy schema after filtering

*For any* PolicyFile and any raw VerificationInput (possibly containing variable names not in the policy), after the filtering step, every assignment key in both premises and claims SHALL match a Variable name in the PolicyFile, and every assignment value SHALL conform to that Variable's declared type. No extra variable names SHALL remain.

**Validates: Requirements 3.6, 3.7, 3.8**

### Property 6: Consistent inputs produce VALID verdict with supporting rules

*For any* PolicyFile and VerificationInput where all premises, claims, and rules are mutually satisfiable, the SMT validator SHALL return a verdict of VALID with a non-empty supportingRules array containing IDs of rules that were satisfied.

**Validates: Requirements 4.3, 5.3**

### Property 7: Contradictory inputs produce INVALID verdict with counterexample

*For any* PolicyFile and VerificationInput where the claims contradict at least one rule given the premises, the SMT validator SHALL return a verdict of INVALID with a non-empty contradictingRules array and a non-empty counterexample string.

**Validates: Requirements 4.4, 5.4, 5.5**

### Property 8: SMT validator determinism

*For any* valid VerificationInput and PolicyFile, invoking the SMT validator twice with identical inputs SHALL produce identical SMTResult objects (same verdict, same rule arrays, same counterexample).

**Validates: Requirements 4.5, 7.5**

### Property 9: Malformed rule expressions produce descriptive errors

*For any* PolicyFile containing a rule whose expression string is not a valid logical expression (random strings, incomplete operators, unbalanced parentheses), the SMT validator SHALL throw an error whose message identifies the malformed rule by its ID.

**Validates: Requirements 4.7**

### Property 10: Result structure invariants across all verdicts

*For any* VerificationResult produced by the verify function (with or without a PolicyFile), the existing fields `errors`, `inaccuracies`, `groundingScore`, `groundingQuality`, `chunkScores`, and `confidenceLevel` SHALL always be populated. When a PolicyFile is used, the `rawAssignments` field SHALL also be present. When the verdict is LOW_CONFIDENCE, `supportingRules` and `contradictingRules` SHALL be empty arrays.

**Validates: Requirements 5.6, 5.7, 6.6**

## Error Handling

### Expression Parsing Errors

When the SMT validator encounters a rule expression it cannot parse, it throws an `ExpressionParseError` with:
- The rule ID (`rule.id`)
- The malformed expression string
- The character position where parsing failed
- A human-readable description of what was expected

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

If `init()` from `z3-solver` throws (WASM loading failure, SharedArrayBuffer unavailable, etc.):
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

The `validatePolicyFile(json: unknown): PolicyFile` function throws a `PolicyValidationError` when:
- Required fields are missing
- Variable `type` is not one of the four allowed values
- A rule references a variable name not defined in the `variables` array
- `enumValues` is missing when `type` is `"enum"`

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
  → Confidence below threshold? → LOW_CONFIDENCE (with actual score)
  → Expression parse error? → throw ExpressionParseError (caller handles)
  → Z3 check succeeds → VALID or INVALID

No PolicyFile provided
  → Existing LLM-as-judge path (unchanged)
```

## Testing Strategy

### Property-Based Tests (fast-check + Vitest)

The project already uses `fast-check` (v3.20.0) and `vitest` (v2.0.3). Property-based tests will be placed in `src/test/` alongside existing test infrastructure.

Each property test runs a minimum of **100 iterations** and is tagged with a comment referencing the design property.

**Test files:**
- `src/test/policyValidation.property.test.ts` — Property 1 (PolicyFile validation)
- `src/test/confidenceScore.property.test.ts` — Properties 2, 3, 4 (confidence computation, threshold, majority vote)
- `src/test/verificationInput.property.test.ts` — Property 5 (schema conformance after filtering)
- `src/test/smtValidator.property.test.ts` — Properties 6, 7, 8, 9 (SMT correctness, determinism, error handling)
- `src/test/verifyFunction.property.test.ts` — Property 10 (result structure invariants)

**fast-check generators needed:**
- `arbitraryVariable()` — generates valid Variable objects with random names, types, and enum values
- `arbitraryRule(variables)` — generates valid Rule objects referencing given variable names with valid expressions
- `arbitraryPolicyFile()` — composes variables and rules into a valid PolicyFile
- `arbitraryAssignment(variables)` — generates Assignment objects conforming to given Variable types
- `arbitraryVerificationInput(policy)` — generates premises and claims conforming to a policy
- `arbitraryMalformedPolicyFile()` — generates JSON objects that violate the PolicyFile schema
- `arbitraryMalformedExpression()` — generates strings that are not valid rule expressions

**PBT library:** fast-check (already in devDependencies)
**Minimum iterations:** 100 per property
**Tag format:** `// Feature: automated-reasoning-verification, Property N: <property text>`

### Example-Based Unit Tests (Vitest)

- `src/test/smtValidator.test.ts` — Requirements 7.1, 7.2, 7.3:
  - VALID case: consistent premises + claims + rules → VALID verdict
  - INVALID case: contradictory claim → INVALID verdict with rule ID
  - LOW_CONFIDENCE case: disagreeing translation runs → LOW_CONFIDENCE verdict
- `src/test/authorPolicy.test.ts` — Requirements 2.2–2.5:
  - Output format matches PolicyFile interface
  - Version defaults to "0.1.0-draft"
  - File output vs stdout routing
- `src/test/translator.test.ts` — Requirements 3.1, 3.2:
  - Mocked Cohere client called N times
  - Response parsed into VerificationInput

### Integration Tests

- `src/test/verifier.integration.test.ts` — Requirements 6.3, 6.4:
  - With PolicyFile → automated reasoning path (mocked translator + SMT)
  - Without PolicyFile → LLM-as-judge path (mocked Cohere)
  - Z3 init failure → graceful fallback

### Test Runner Configuration

Tests use the existing `vitest.config.ts` with `jsdom` environment. SMT validator tests may need a longer timeout due to Z3 WASM initialization:

```typescript
// In smtValidator tests
describe('SMT Validator', () => {
  // Z3 WASM init can take a few seconds
  vi.setConfig({ testTimeout: 30_000 });
  // ...
});
```
