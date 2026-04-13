# Implementation Plan: Automated Reasoning Verification Pipeline

## Overview

This plan implements a two-phase automated reasoning pipeline that replaces the LLM-as-judge verification with deterministic SMT-based formal verification. Tasks are ordered to build foundational types first, then core modules (translator, SMT validator), then integration into the existing `verify()` function, and finally the CLI tool. Property-based and unit tests are interleaved close to their implementation tasks.

## Tasks

- [x] 1. Install z3-solver dependency and set up policy schema types
  - [x] 1.1 Add z3-solver npm package to project dependencies
    - Run `npm install z3-solver` to add it to `package.json` dependencies
    - Verify the package is importable from TypeScript
    - _Requirements: 8.1, 8.2_

  - [x] 1.2 Create policy schema module (`src/shared/policySchema.ts`)
    - Define `Variable` interface with `name`, `type` (union of "string" | "number" | "boolean" | "enum"), and optional `enumValues`
    - Define `Rule` interface with `id`, `description`, `expression`, and `variables` fields
    - Define `PolicyFile` interface with `version`, `description`, `variables`, and `rules` fields
    - Define `Assignment` interface with `variableName` and `value` fields
    - Define `VerificationInput` interface with `premises` and `claims` arrays of `Assignment`
    - Define `VerificationVerdict` type as `'VALID' | 'INVALID' | 'LOW_CONFIDENCE'`
    - Define `SMTResult` interface with `verdict`, `confidenceScore`, `supportingRules`, `contradictingRules`, optional `counterexample`, and `rawAssignments`
    - Define `PolicyValidationError` class with `issues: string[]` field
    - Define `ExpressionParseError` class with `ruleId`, `expression`, `position`, and `expected` fields
    - Implement `validatePolicyFile(json: unknown): PolicyFile` function that validates required fields, variable types, rule variable references, and enum constraints
    - Export all types and functions
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [ ]* 1.3 Write property test for PolicyFile validation (Property 1)
    - **Property 1: PolicyFile validation rejects malformed input**
    - Use fast-check to generate arbitrary malformed JSON objects (missing fields, invalid types, undefined variable references, missing enumValues for enum types)
    - Assert that `validatePolicyFile` throws `PolicyValidationError` with descriptive issues for every malformed input
    - Also generate valid PolicyFile objects and assert they pass validation
    - Minimum 100 iterations
    - **Validates: Requirements 2.6**

  - [x] 1.4 Extend `VerificationResult` in `src/shared/types.ts`
    - Add optional fields: `verdict`, `confidenceScore`, `supportingRules`, `contradictingRules`, `counterexample`, `rawAssignments`
    - Ensure existing fields remain required and unchanged for backward compatibility
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.5_

- [x] 2. Implement the Translation Step (`src/rag/translator.ts`)
  - [x] 2.1 Create translator module with multi-run translation logic
    - Define `TranslationConfig` interface with `runs` (default: 3) and `confidenceThreshold` (default: 0.7)
    - Implement `translate(answer, chunks, policy, apiKey, config?)` function
    - Each run calls Cohere Command with `responseFormat: { type: 'json_object' }` and a schema matching `VerificationInput`
    - System prompt instructs the model to map chunk facts to premises and answer assertions to claims using policy variable names and types
    - Implement multi-run agreement algorithm: count per-assignment agreement, compute confidence score, select majority-vote values
    - Discard variable names not present in the PolicyFile and log warnings
    - If confidence < threshold, return `SMTResult` with `verdict: 'LOW_CONFIDENCE'` immediately
    - Handle individual run failures: exclude failed runs, return LOW_CONFIDENCE if fewer than 2 successful runs
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8_

  - [ ]* 2.2 Write property tests for confidence scoring (Properties 2, 3, 4)
    - **Property 2: Confidence score is bounded and reflects agreement**
    - Generate arbitrary arrays of VerificationInput objects, compute confidence, assert result is in [0.0, 1.0] and equals the correct ratio
    - **Property 3: Below-threshold confidence produces LOW_CONFIDENCE**
    - Generate translation run arrays with low agreement, assert verdict is LOW_CONFIDENCE with empty rule arrays
    - **Property 4: Majority-vote selection is correct**
    - Generate run arrays with sufficient agreement, assert agreed VerificationInput contains only majority-vote assignments
    - Minimum 100 iterations per property
    - **Validates: Requirements 3.3, 3.4, 3.5, 5.2, 5.7**

  - [ ]* 2.3 Write property test for VerificationInput schema conformance (Property 5)
    - **Property 5: VerificationInput conforms to policy schema after filtering**
    - Generate arbitrary PolicyFile and raw VerificationInput with extra/invalid variable names
    - Apply filtering logic, assert all remaining assignment keys match policy variable names and values conform to declared types
    - Minimum 100 iterations
    - **Validates: Requirements 3.6, 3.7, 3.8**

  - [ ]* 2.4 Write unit tests for translator (`src/test/translator.test.ts`)
    - Mock Cohere client to return controlled VerificationInput responses
    - Test that Cohere is called N times (configurable runs)
    - Test response parsing into VerificationInput
    - Test variable name filtering (discard unknown variables)
    - _Requirements: 3.1, 3.2_

- [x] 3. Checkpoint — Verify translation step
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement the SMT Validator (`src/rag/smtValidator.ts`)
  - [x] 4.1 Create SMT validator module with Z3 encoding and expression parser
    - Implement `validateSMT(input: VerificationInput, policy: PolicyFile): Promise<SMTResult>`
    - Initialize Z3 via `init()` from `z3-solver`, create a `Context`
    - Declare Z3 variables: `boolean` → `Bool.const`, `number` → `Int.const`, `string`/`enum` → `Int.const` with enum-to-integer mapping
    - Assert premises as equality constraints
    - Assert claims as equality constraints
    - Implement a lightweight recursive-descent expression parser for rule expressions supporting: comparisons (`>`, `<`, `>=`, `<=`, `==`, `!=`), logical operators (`&&`, `||`, `!`, `=>`), variable references, and literal values
    - Assert parsed rule expressions as Z3 constraints
    - Call `solver.check()`: `sat` → VALID with supporting rule IDs, `unsat` → INVALID with contradicting rule IDs and counterexample
    - Throw `ExpressionParseError` for malformed rule expressions with rule ID and position
    - Ensure no LLM calls or non-deterministic external services
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [ ]* 4.2 Write property tests for SMT validator (Properties 6, 7, 8, 9)
    - **Property 6: Consistent inputs produce VALID verdict with supporting rules**
    - Generate PolicyFile and VerificationInput where all constraints are satisfiable, assert VALID with non-empty supportingRules
    - **Property 7: Contradictory inputs produce INVALID verdict with counterexample**
    - Generate PolicyFile and VerificationInput where claims contradict rules, assert INVALID with non-empty contradictingRules and counterexample
    - **Property 8: SMT validator determinism**
    - Generate valid inputs, invoke validateSMT twice, assert identical SMTResult objects
    - **Property 9: Malformed rule expressions produce descriptive errors**
    - Generate PolicyFile with malformed expression strings, assert ExpressionParseError is thrown with the rule ID in the message
    - Minimum 100 iterations per property
    - **Validates: Requirements 4.3, 4.4, 4.5, 4.7, 5.3, 5.4, 5.5, 7.5**

  - [ ]* 4.3 Write unit tests for SMT validator (`src/test/smtValidator.test.ts`)
    - VALID case: premises + claims consistent with rules → VALID verdict with supporting rule IDs
    - INVALID case: claim contradicts a rule given premises → INVALID verdict with contradicting rule ID and counterexample
    - Use the DefTech policy example from the design (commsMode, isEmergency, etc.)
    - Set extended timeout (30s) for Z3 WASM initialization
    - _Requirements: 7.1, 7.2, 7.4_

- [x] 5. Checkpoint — Verify SMT validator
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Integrate into the existing verify function and wire components
  - [x] 6.1 Modify `src/rag/verifier.ts` to support automated reasoning path
    - Add optional `policy?: PolicyFile` parameter to the `verify()` function signature
    - Implement routing logic: if `policy` is provided, execute translation → SMT validation path; otherwise, run existing LLM-as-judge
    - When policy is provided: call `translate()`, check for LOW_CONFIDENCE early return, then call `validateSMT()`
    - Map `SMTResult` fields onto extended `VerificationResult` (verdict, confidenceScore, supportingRules, contradictingRules, counterexample, rawAssignments)
    - Map SMT verdict to existing fields per design table: VALID → green/strong/no errors, INVALID → red/weak/errors from contradicting rules, LOW_CONFIDENCE → orange/moderate/no errors
    - Always populate existing fields (errors, inaccuracies, groundingScore, groundingQuality, chunkScores, confidenceLevel)
    - Implement Z3 initialization failure fallback: catch init errors, log warning, fall back to LLM-as-judge
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 8.3_

  - [ ]* 6.2 Write property test for result structure invariants (Property 10)
    - **Property 10: Result structure invariants across all verdicts**
    - Generate VerificationResult objects from both code paths (with and without PolicyFile)
    - Assert existing fields are always populated
    - Assert rawAssignments is present when PolicyFile is used
    - Assert supportingRules and contradictingRules are empty when verdict is LOW_CONFIDENCE
    - Minimum 100 iterations
    - **Validates: Requirements 5.6, 5.7, 6.6**

  - [ ]* 6.3 Write integration tests (`src/test/verifier.integration.test.ts`)
    - Test with PolicyFile → automated reasoning path executes (mock translator + SMT validator)
    - Test without PolicyFile → LLM-as-judge path executes (mock Cohere)
    - Test Z3 init failure → graceful fallback to LLM-as-judge
    - Test LOW_CONFIDENCE from translation → correct result structure
    - _Requirements: 6.3, 6.4, 7.3, 8.3_

- [x] 7. Checkpoint — Verify integration
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement Policy Authoring CLI (`scripts/author-policy.ts`)
  - [x] 8.1 Create CLI script for policy authoring
    - Implement `authorPolicy(sourceText, apiKey): Promise<PolicyFile>` function
    - Call Cohere Command with `responseFormat: { type: 'json_object' }` and a JSON schema matching PolicyFile
    - System prompt instructs the model to extract domain concepts as typed variables and business rules as logical expressions
    - Parse and validate the response using `validatePolicyFile()`
    - CLI entry point: read source text from stdin or file argument, parse `--output` flag
    - Set `version` to `"0.1.0-draft"` in the output
    - Write to `--output` path if specified, otherwise print to stdout
    - On validation failure, print descriptive error and exit with code 1
    - Executable via `tsx scripts/author-policy.ts`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [ ]* 8.2 Write unit tests for CLI (`src/test/authorPolicy.test.ts`)
    - Mock Cohere client to return controlled PolicyFile JSON
    - Test output format matches PolicyFile interface
    - Test version defaults to "0.1.0-draft"
    - Test file output vs stdout routing
    - Test validation failure produces error and non-zero exit
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6_

- [x] 9. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation after each major module
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases
- The project uses TypeScript, Vitest, and fast-check (all already configured)
- Z3 WASM initialization may require extended test timeouts (30s)
