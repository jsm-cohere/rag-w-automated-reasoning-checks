# Requirements Document

## Introduction

This feature replaces the existing LLM-as-judge verification step in the DefTech RAG Assistant with a two-phase automated reasoning pipeline. Phase one (offline, one-time) uses Cohere Command to extract typed variables and business rules from source documents, producing a versioned, human-reviewable policy file. Phase two (runtime, per response) translates the generated answer into variable assignments against the frozen policy schema using Cohere Command (run multiple times for confidence), then passes the agreed assignments to the Z3 SMT solver for deterministic formal verification. The result is a structured verdict: VALID, INVALID, or LOW_CONFIDENCE.

## Glossary

- **Policy_Authoring_CLI**: A tsx-based command-line script (`scripts/author-policy.ts`) that takes source text as input and uses Cohere Command to extract a draft policy file for human review.
- **Policy_File**: A versioned JSON file (`public/policy.json`) containing typed variables (with optional human-readable descriptions) and business rules extracted from source documents. Frozen by a human reviewer before runtime use.
- **Policy_Schema**: A TypeScript-typed structure (`src/shared/policySchema.ts`) defining the shape of a Policy_File, including Variable definitions, Rule definitions, and metadata.
- **Variable**: A typed named value within the Policy_Schema (e.g., string, number, boolean, enum) representing a domain concept extracted from source documents. Includes an optional `description` field for human-readable display in the UI.
- **Rule**: A logical constraint within the Policy_Schema expressing a business rule over one or more Variables (e.g., implications, bounds, mutual exclusions).
- **Translation_Step**: The runtime process (`src/rag/translator.ts`) where Cohere Command converts the generated answer text into variable assignments (claims only) against the frozen Policy_Schema. Only the answer text is sent to the model — source chunks are not included to avoid false positives from chunk content.
- **Verification_Input**: A typed TypeScript object containing premises (always empty in current implementation) and claims (assertions extracted from the generated answer), each expressed as key-value pairs mapped to the Policy_Schema.
- **SMT_Validator**: A deterministic module (`src/rag/smtValidator.ts`) that encodes Verification_Input and Policy_File rules into Z3 SMT constraints and checks satisfiability per-rule. Z3 is loaded in the browser via dynamic script loading from `/z3-built.js`. No LLM is involved in this step.
- **Confidence_Score**: A numeric score (0.0–1.0) computed from the agreement rate across multiple Translation_Step runs.
- **Verification_Verdict**: One of VALID, INVALID, or LOW_CONFIDENCE, representing the outcome of the automated reasoning pipeline.
- **Verification_Result**: The structured output object of the pipeline, containing the Verification_Verdict, Confidence_Score, supporting or contradicting rules, raw variable assignments, counterexample (for INVALID), and policyUsed metadata for UI display.
- **Existing_Verify_Function**: The current `verify()` function in `src/rag/verifier.ts` with signature `(answer: string, chunks: ScoredChunk[], apiKey: string, policy?: PolicyFile) => Promise<VerificationResult>`.

## Requirements

### Requirement 1: Policy Schema Type Definitions

**User Story:** As a developer, I want TypeScript interfaces for the policy schema, so that policy files are strongly typed and validated at compile time.

#### Acceptance Criteria

1. THE Policy_Schema SHALL define a `Variable` interface with fields for `name` (string), `type` (one of "string", "number", "boolean", "enum"), an optional `enumValues` (string array), and an optional `description` (string) for human-readable display.
2. THE Policy_Schema SHALL define a `Rule` interface with fields for `id` (string), `description` (string), `expression` (string representing a logical constraint), and `variables` (array of Variable names referenced by the rule).
3. THE Policy_Schema SHALL define a `PolicyFile` interface with fields for `version` (string), `description` (string), `variables` (array of Variable), and `rules` (array of Rule).
4. THE Policy_Schema SHALL be exported from `src/shared/policySchema.ts` so that both the CLI and runtime modules can import the same types.
5. THE Policy_Schema SHALL define `PolicyValidationError` and `ExpressionParseError` error classes for structured error reporting.
6. THE Policy_Schema SHALL export a `validatePolicyFile(json: unknown): PolicyFile` function that validates raw JSON against the schema and throws `PolicyValidationError` with descriptive issues on failure.

### Requirement 2: Policy Authoring via CLI

**User Story:** As a domain expert, I want a CLI script that extracts a draft policy file from source text, so that I can review and freeze it before it is used at runtime.

#### Acceptance Criteria

1. WHEN source text is provided as input, THE Policy_Authoring_CLI SHALL use Cohere Command (`command-a-03-2025`) to extract typed variables and business rules from the text.
2. WHEN extraction completes, THE Policy_Authoring_CLI SHALL output a draft Policy_File in JSON format conforming to the PolicyFile interface.
3. THE Policy_Authoring_CLI SHALL include a `version` field in the output set to a default value of "0.1.0-draft".
4. WHEN the output file path is specified via a `--output` or `-o` command-line argument, THE Policy_Authoring_CLI SHALL write the draft Policy_File to that path.
5. WHEN no output file path is specified, THE Policy_Authoring_CLI SHALL print the draft Policy_File to stdout.
6. IF Cohere Command returns a response that does not conform to the PolicyFile interface, THEN THE Policy_Authoring_CLI SHALL report a descriptive error message and exit with a non-zero exit code.
7. THE Policy_Authoring_CLI SHALL be executable via `tsx scripts/author-policy.ts`.

### Requirement 3: Translation Step (LLM-Based Variable Assignment)

**User Story:** As the verification pipeline, I want to translate a generated answer into typed variable assignments against the frozen policy, so that the SMT solver receives structured input.

#### Acceptance Criteria

1. WHEN a generated answer is provided, THE Translation_Step SHALL use Cohere Command (`command-a-03-2025`) to produce a Verification_Input object containing claims as key-value pairs mapped to the Policy_Schema. Only the answer text is sent to the model — source chunks are NOT included in the prompt to avoid false positives from chunk content.
2. THE Translation_Step SHALL execute the Cohere Command translation a configurable number of times (default: 3) for the same input, running all calls in parallel.
3. WHEN all translation runs complete, THE Translation_Step SHALL compute a Confidence_Score based on the agreement rate across runs, defined as the ratio of assignments with majority agreement (> N/2) to total unique assignments.
4. WHEN the Confidence_Score is below a configurable threshold (default: 0.3), THE Translation_Step SHALL return a Verification_Verdict of LOW_CONFIDENCE without invoking the SMT_Validator.
5. WHEN the Confidence_Score meets or exceeds the threshold, THE Translation_Step SHALL produce a single agreed Verification_Input by selecting the variable assignments that appeared in a strict majority (> N/2) of runs.
6. THE Verification_Input SHALL define claims as an array of key-value pairs where each key matches a Variable name in the Policy_Schema and each value conforms to the Variable type.
7. IF a translation run produces variable names not present in the Policy_Schema, THEN THE Translation_Step SHALL discard those variables and log a warning.
8. THE Translation_Step SHALL deduplicate assignments so each variable name appears at most once in the output.
9. THE Translation_Step SHALL instruct the model to match meaning regardless of language, supporting multilingual answers (e.g., French).
10. ALL values in the Cohere JSON schema SHALL be encoded as strings, then coerced back to correct types (boolean, number) after parsing.
11. THE premises array in the Verification_Input SHALL always be empty (only claims are extracted from the answer).
12. IF fewer than 2 translation runs succeed, THE Translation_Step SHALL return LOW_CONFIDENCE with confidenceScore 0.

### Requirement 4: SMT Validation Step (Deterministic Formal Check)

**User Story:** As the verification pipeline, I want to formally check whether claims are satisfiable given the policy rules using Z3, so that verification is deterministic and explainable.

#### Acceptance Criteria

1. WHEN a Verification_Input and a Policy_File are provided, THE SMT_Validator SHALL encode all claims and policy rules as Z3 constraints.
2. THE SMT_Validator SHALL load Z3 in the browser via dynamic script loading from `/z3-built.js` (copied to `public/`), with a `global` polyfill for browser compatibility.
3. THE SMT_Validator SHALL check each rule individually against the base constraints (per-rule checking), rather than asserting all rules at once.
4. WHEN all individually-checked rules are satisfiable with the claims, THE SMT_Validator SHALL return a Verification_Verdict of VALID along with an array of supporting Rule IDs.
5. WHEN one or more rules are unsatisfiable with the claims, THE SMT_Validator SHALL return a Verification_Verdict of INVALID along with an array of contradicting Rule IDs and a counterexample string describing the contradictions.
6. THE SMT_Validator SHALL produce identical results for identical inputs across all invocations (deterministic behavior).
7. THE SMT_Validator SHALL NOT invoke any LLM or non-deterministic external service.
8. IF the Policy_File contains a rule with an expression that cannot be parsed into Z3 constraints, THEN THE SMT_Validator SHALL throw an `ExpressionParseError` identifying the malformed rule by its ID, expression, position, and expected token.
9. THE SMT_Validator SHALL skip rules whose referenced variables have no assignments in the Verification_Input (not flagged as errors).
10. THE SMT_Validator SHALL use a recursive-descent expression parser supporting: comparisons (`>`, `<`, `>=`, `<=`, `==`, `!=`), logical operators (`&&`, `||`, `!`, `=>`), variable references, and literal values (numbers, booleans, single-quoted strings for enums).

### Requirement 5: Structured Verification Result

**User Story:** As a frontend consumer, I want the verification result to include a verdict, confidence score, rule references, and raw assignments, so that I can display detailed reasoning to the user.

#### Acceptance Criteria

1. THE Verification_Result SHALL include a `verdict` field with value "VALID", "INVALID", or "LOW_CONFIDENCE".
2. THE Verification_Result SHALL include a `confidenceScore` field as a number between 0.0 and 1.0.
3. WHEN the verdict is VALID, THE Verification_Result SHALL include a `supportingRules` array containing the IDs of rules that support the claims.
4. WHEN the verdict is INVALID, THE Verification_Result SHALL include a `contradictingRules` array containing the IDs of rules that contradict the claims.
5. WHEN the verdict is INVALID, THE Verification_Result SHALL include a `counterexample` field describing the contradiction.
6. THE Verification_Result SHALL include a `rawAssignments` field containing the variable assignments used for SMT validation.
7. WHEN the verdict is LOW_CONFIDENCE, THE Verification_Result SHALL include the `confidenceScore` and `rawAssignments` fields, and the `supportingRules` and `contradictingRules` arrays SHALL be empty.
8. THE Verification_Result SHALL include a `policyUsed` field containing the policy description, rule summaries (id + description), and variable summaries (name + optional description) for UI display.

### Requirement 6: Backward-Compatible Verify Function

**User Story:** As a developer, I want the existing `verify()` function signature to be preserved or extended, so that the rest of the demo pipeline does not break.

#### Acceptance Criteria

1. THE Existing_Verify_Function SHALL continue to accept the parameters `(answer: string, chunks: ScoredChunk[], apiKey: string)` and return `Promise<VerificationResult>`.
2. THE Existing_Verify_Function SHALL be extended to accept an optional fourth parameter `policy?: PolicyFile` for automated reasoning verification.
3. WHEN a Policy_File is provided, THE Existing_Verify_Function SHALL execute the two-phase automated reasoning pipeline (Translation_Step followed by SMT_Validator) instead of the LLM-as-judge approach.
4. WHEN no Policy_File is provided, THE Existing_Verify_Function SHALL fall back to the existing LLM-as-judge verification behavior.
5. THE VerificationResult type SHALL be extended with optional fields for `verdict`, `confidenceScore`, `supportingRules`, `contradictingRules`, `counterexample`, `rawAssignments`, and `policyUsed` so that existing consumers are not broken.
6. THE Existing_Verify_Function SHALL continue to populate the existing `errors`, `inaccuracies`, `groundingScore`, `groundingQuality`, `chunkScores`, and `confidenceLevel` fields in all code paths.
7. THE `classifyConfidenceLevel` function SHALL use the verdict to determine the confidence icon when automated reasoning ran: VALID→green, INVALID→red, LOW_CONFIDENCE→orange.
8. IF Z3 initialization fails, THE Existing_Verify_Function SHALL fall back to LLM-as-judge verification and log a warning.

### Requirement 7: Unit Tests for SMT Validation

**User Story:** As a developer, I want unit tests covering the SMT validation step, so that I can verify correctness of the formal reasoning logic.

#### Acceptance Criteria

1. THE test suite SHALL include a test case where claims are consistent with all policy rules, and the SMT_Validator returns a Verification_Verdict of VALID.
2. THE test suite SHALL include a test case where a claim contradicts a policy rule, and the SMT_Validator returns a Verification_Verdict of INVALID with the contradicting rule identified.
3. THE test suite SHALL include a test case where translation runs disagree, resulting in a Confidence_Score below the threshold, and the pipeline returns a Verification_Verdict of LOW_CONFIDENCE.
4. THE test suite SHALL use Vitest as the test runner, consistent with the existing project configuration.
5. THE test suite SHALL use fast-check for property-based testing of the SMT_Validator to verify that for all valid Verification_Input objects, the SMT_Validator returns a deterministic result (same input always produces same output).

### Requirement 8: Z3 Solver Dependency Integration

**User Story:** As a developer, I want the Z3 WASM solver loaded in the browser, so that the SMT validation step can execute client-side.

#### Acceptance Criteria

1. WHEN the project is built, THE z3-solver package SHALL be listed as a dependency in `package.json`.
2. THE Z3 WASM files (`z3-built.js` and `z3-built.wasm`) SHALL be copied to `public/` for browser loading via dynamic script tag.
3. THE Vite dev server SHALL be configured with CORS headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) required by Z3's SharedArrayBuffer usage.
4. THE SMT_Validator SHALL include a `global` polyfill (`globalThis.global = globalThis`) for browser compatibility with the z3-solver WASM module.
5. IF the Z3 WASM files fail to load at runtime, THEN THE SMT_Validator SHALL report a descriptive error and the Existing_Verify_Function SHALL fall back to LLM-as-judge verification.

### Requirement 9: Frontend UI Integration

**User Story:** As a user, I want to see the automated reasoning verdict, policy rule results, and extracted facts in the UI, so that I can understand how the answer was verified.

#### Acceptance Criteria

1. THE App.tsx component SHALL load `policy.json` from `public/` via fetch on startup and pass it to the `verify()` function.
2. THE DetailModal component SHALL display a verdict badge colored by verdict: VALID (green), INVALID (red), LOW_CONFIDENCE (orange).
3. THE DetailModal component SHALL show the confidence percentage only for LOW_CONFIDENCE verdicts (since Z3 results are mathematically certain for VALID/INVALID).
4. THE DetailModal component SHALL display policy rules as a checklist with ✓ (green) for supporting rules and ✗ (red) for contradicting rules, showing only evaluated rules (skipped rules are hidden).
5. THE DetailModal component SHALL display the counterexample text for INVALID verdicts.
6. THE DetailModal component SHALL include a collapsible "extracted facts" section showing claims from the answer with human-readable variable descriptions from the policy.
7. THE DetailModal component SHALL display explanatory text for each verdict type.
8. THE HoverTooltip component SHALL show the verdict label and rule counts (supporting/contradicting) when automated reasoning ran.
9. ALL automated reasoning UI strings SHALL be fully translated in both English and French via the i18n system.
