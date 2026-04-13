# Requirements Document

## Introduction

This feature replaces the existing LLM-as-judge verification step in the DefTech RAG Assistant with a two-phase automated reasoning pipeline. Phase one (offline, one-time) uses Cohere Command to extract typed variables and business rules from source documents, producing a versioned, human-reviewable policy file. Phase two (runtime, per response) translates generated answers and retrieved chunks into variable assignments against the frozen policy schema using Cohere Command (run multiple times for confidence), then passes the agreed assignments to the Z3 SMT solver for deterministic formal verification. The result is a structured verdict: VALID, INVALID, or LOW_CONFIDENCE.

## Glossary

- **Policy_Authoring_CLI**: A ts-node command-line script that takes source text as input and uses Cohere Command to extract a draft policy file for human review.
- **Policy_File**: A versioned JSON or TypeScript file containing typed variables and business rules extracted from source documents. Frozen by a human reviewer before runtime use.
- **Policy_Schema**: A TypeScript-typed structure defining the shape of a Policy_File, including Variable definitions, Rule definitions, and metadata.
- **Variable**: A typed named value within the Policy_Schema (e.g., string, number, boolean, enum) representing a domain concept extracted from source documents.
- **Rule**: A logical constraint within the Policy_Schema expressing a business rule over one or more Variables (e.g., implications, bounds, mutual exclusions).
- **Translation_Step**: The runtime process where Cohere Command converts a generated answer and its retrieved chunks into variable assignments (premises and claims) against the frozen Policy_Schema.
- **Verification_Input**: A typed TypeScript object containing premises (known facts from retrieved chunks) and claims (assertions from the generated answer), each expressed as key-value pairs mapped to the Policy_Schema.
- **SMT_Validator**: A deterministic module that encodes Verification_Input and Policy_File rules into Z3 SMT constraints and checks satisfiability. No LLM is involved in this step.
- **Confidence_Score**: A numeric score (0.0–1.0) computed from the agreement rate across multiple Translation_Step runs.
- **Verification_Verdict**: One of VALID, INVALID, or LOW_CONFIDENCE, representing the outcome of the automated reasoning pipeline.
- **Verification_Result**: The structured output object of the pipeline, containing the Verification_Verdict, Confidence_Score, supporting or contradicting rules, and raw variable assignments.
- **Existing_Verify_Function**: The current `verify()` function in `src/rag/verifier.ts` with signature `(answer: string, chunks: ScoredChunk[], apiKey: string) => Promise<VerificationResult>`.

## Requirements

### Requirement 1: Policy Schema Type Definitions

**User Story:** As a developer, I want TypeScript interfaces for the policy schema, so that policy files are strongly typed and validated at compile time.

#### Acceptance Criteria

1. THE Policy_Schema SHALL define a `Variable` interface with fields for `name` (string), `type` (one of "string", "number", "boolean", "enum"), and an optional `enumValues` (string array).
2. THE Policy_Schema SHALL define a `Rule` interface with fields for `id` (string), `description` (string), `expression` (string representing a logical constraint), and `variables` (array of Variable names referenced by the rule).
3. THE Policy_Schema SHALL define a `PolicyFile` interface with fields for `version` (string), `description` (string), `variables` (array of Variable), and `rules` (array of Rule).
4. THE Policy_Schema SHALL be exported from a dedicated module within `src/shared/` so that both the CLI and runtime modules can import the same types.

### Requirement 2: Policy Authoring via CLI

**User Story:** As a domain expert, I want a CLI script that extracts a draft policy file from source text, so that I can review and freeze it before it is used at runtime.

#### Acceptance Criteria

1. WHEN source text is provided as input, THE Policy_Authoring_CLI SHALL use Cohere Command to extract typed variables and business rules from the text.
2. WHEN extraction completes, THE Policy_Authoring_CLI SHALL output a draft Policy_File in JSON format conforming to the PolicyFile interface.
3. THE Policy_Authoring_CLI SHALL include a `version` field in the output set to a default value of "0.1.0-draft".
4. WHEN the output file path is specified via a command-line argument, THE Policy_Authoring_CLI SHALL write the draft Policy_File to that path.
5. WHEN no output file path is specified, THE Policy_Authoring_CLI SHALL print the draft Policy_File to stdout.
6. IF Cohere Command returns a response that does not conform to the PolicyFile interface, THEN THE Policy_Authoring_CLI SHALL report a descriptive error message and exit with a non-zero exit code.
7. THE Policy_Authoring_CLI SHALL be executable via `tsx scripts/author-policy.ts`.

### Requirement 3: Translation Step (LLM-Based Variable Assignment)

**User Story:** As the verification pipeline, I want to translate a generated answer and its retrieved chunks into typed variable assignments against the frozen policy, so that the SMT solver receives structured input.

#### Acceptance Criteria

1. WHEN a generated answer and retrieved chunks are provided, THE Translation_Step SHALL use Cohere Command to produce a Verification_Input object containing premises and claims as key-value pairs mapped to the Policy_Schema.
2. THE Translation_Step SHALL execute the Cohere Command translation a configurable number of times (default: 3) for the same input.
3. WHEN all translation runs complete, THE Translation_Step SHALL compute a Confidence_Score based on the agreement rate across runs.
4. WHEN the Confidence_Score is below a configurable threshold (default: 0.7), THE Translation_Step SHALL return a Verification_Verdict of LOW_CONFIDENCE without invoking the SMT_Validator.
5. WHEN the Confidence_Score meets or exceeds the threshold, THE Translation_Step SHALL produce a single agreed Verification_Input by selecting the variable assignments that appeared in the majority of runs.
6. THE Verification_Input SHALL define premises as an array of key-value pairs where each key matches a Variable name in the Policy_Schema and each value conforms to the Variable type.
7. THE Verification_Input SHALL define claims as an array of key-value pairs where each key matches a Variable name in the Policy_Schema and each value conforms to the Variable type.
8. IF a translation run produces variable names not present in the Policy_Schema, THEN THE Translation_Step SHALL discard those variables and log a warning.

### Requirement 4: SMT Validation Step (Deterministic Formal Check)

**User Story:** As the verification pipeline, I want to formally check whether claims are satisfiable given the premises and policy rules using Z3, so that verification is deterministic and explainable.

#### Acceptance Criteria

1. WHEN a Verification_Input and a Policy_File are provided, THE SMT_Validator SHALL encode all premises, claims, and policy rules as Z3 constraints.
2. THE SMT_Validator SHALL use the z3-solver npm package to check satisfiability of the encoded constraints.
3. WHEN the Z3 solver determines the constraints are satisfiable, THE SMT_Validator SHALL return a Verification_Verdict of VALID along with an array of supporting Rule IDs.
4. WHEN the Z3 solver determines the constraints are unsatisfiable, THE SMT_Validator SHALL return a Verification_Verdict of INVALID along with an array of contradicting Rule IDs and a counterexample derived from the unsatisfiable core.
5. THE SMT_Validator SHALL produce identical results for identical inputs across all invocations (deterministic behavior).
6. THE SMT_Validator SHALL NOT invoke any LLM or non-deterministic external service.
7. IF the Policy_File contains a rule with an expression that cannot be parsed into Z3 constraints, THEN THE SMT_Validator SHALL report a descriptive error identifying the malformed rule.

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

### Requirement 6: Backward-Compatible Verify Function

**User Story:** As a developer, I want the existing `verify()` function signature to be preserved or extended, so that the rest of the demo pipeline does not break.

#### Acceptance Criteria

1. THE Existing_Verify_Function SHALL continue to accept the parameters `(answer: string, chunks: ScoredChunk[], apiKey: string)` and return `Promise<VerificationResult>`.
2. THE Existing_Verify_Function SHALL be extended to accept an optional fourth parameter for the Policy_File to use for automated reasoning verification.
3. WHEN a Policy_File is provided, THE Existing_Verify_Function SHALL execute the two-phase automated reasoning pipeline (Translation_Step followed by SMT_Validator) instead of the LLM-as-judge approach.
4. WHEN no Policy_File is provided, THE Existing_Verify_Function SHALL fall back to the existing LLM-as-judge verification behavior.
5. THE VerificationResult type SHALL be extended with optional fields for `verdict`, `confidenceScore`, `supportingRules`, `contradictingRules`, `counterexample`, and `rawAssignments` so that existing consumers are not broken.
6. THE Existing_Verify_Function SHALL continue to populate the existing `errors`, `inaccuracies`, `groundingScore`, `groundingQuality`, `chunkScores`, and `confidenceLevel` fields in all code paths.

### Requirement 7: Unit Tests for SMT Validation

**User Story:** As a developer, I want unit tests covering the SMT validation step, so that I can verify correctness of the formal reasoning logic.

#### Acceptance Criteria

1. THE test suite SHALL include a test case where premises and claims are consistent with all policy rules, and the SMT_Validator returns a Verification_Verdict of VALID.
2. THE test suite SHALL include a test case where a claim contradicts a policy rule given the premises, and the SMT_Validator returns a Verification_Verdict of INVALID with the contradicting rule identified.
3. THE test suite SHALL include a test case where translation runs disagree, resulting in a Confidence_Score below the threshold, and the pipeline returns a Verification_Verdict of LOW_CONFIDENCE.
4. THE test suite SHALL use Vitest as the test runner, consistent with the existing project configuration.
5. THE test suite SHALL use fast-check for property-based testing of the SMT_Validator to verify that for all valid Verification_Input objects, the SMT_Validator returns a deterministic result (same input always produces same output).

### Requirement 8: Z3 Solver Dependency Integration

**User Story:** As a developer, I want the z3-solver npm package added to the project, so that the SMT validation step can execute.

#### Acceptance Criteria

1. WHEN the project is built, THE z3-solver package SHALL be listed as a dependency in `package.json`.
2. THE z3-solver package SHALL be importable from TypeScript modules without additional configuration beyond standard tsconfig settings.
3. IF the z3-solver package fails to initialize at runtime, THEN THE SMT_Validator SHALL report a descriptive error and the Existing_Verify_Function SHALL fall back to LLM-as-judge verification.
