# Implementation Plan: Confidence Indicator

## Overview

Add a post-generation verification layer to the DefTech RAG Assistant. The implementation follows the dependency order: shared types → theme tokens → translations → verifier logic → UI components → pipeline integration → App wiring. Each step builds incrementally so there is no orphaned code.

## Tasks

- [x] 1. Extend shared types and theme tokens
  - [x] 1.1 Add new types to `src/shared/types.ts`
    - Add `ConfidenceLevel`, `GroundingQuality`, `VerificationIssue`, `ChunkScore`, and `VerificationResult` types
    - Extend `RAGResult` with optional `rerankedChunks?: ScoredChunk[]` field
    - Extend `ChatMessage` with optional `verification?: VerificationResult | null` field
    - _Requirements: 1.3, 1.6, 1.7, 1.8, 2.1, 2.5, 2.8, 8.1_

  - [x] 1.2 Add confidence color tokens to `src/styles/theme.ts`
    - Add `confidenceGreen: '#3fb950'` and `confidenceOrange: '#d29922'` to the theme object
    - Existing `error: '#f85149'` is reused for red
    - _Requirements: 3.6, 3.7_

  - [x] 1.3 Add translation keys to `src/i18n/translations.ts`
    - Add all new keys to the `Translations` interface: `confidenceGreen`, `confidenceOrange`, `confidenceRed`, `verificationErrors`, `verificationInaccuracies`, `sourceGrounding`, `groundingStrong`, `groundingModerate`, `groundingWeak`, `detailModalTitle`, `detailModalClose`, `verifying`, `verifyStepLabel`, `verifyStepDesc`, `chunkScoresHeading`, `noIssuesFound`
    - Add EN and FR values for each key as specified in the design
    - _Requirements: 7.1, 7.2, 7.3_

- [x] 2. Implement verifier module
  - [x] 2.1 Create `src/rag/verifier.ts` with core logic functions
    - Implement `computeGroundingScore(chunks: ScoredChunk[]): number` — arithmetic mean of `chunk.score`, returns 0 for empty array
    - Implement `classifyGroundingQuality(score: number): GroundingQuality` — strong (≥0.7), moderate (≥0.3), weak (<0.3)
    - Implement `classifyConfidenceLevel(result: VerificationResult): ConfidenceLevel` — red if errors≥1, orange if inaccuracies≥3 or grounding weak, green otherwise
    - Implement `parseVerificationResponse(json: unknown): { errors: VerificationIssue[]; inaccuracies: VerificationIssue[] }` — validates structure, filters malformed items, returns empty arrays on invalid input
    - _Requirements: 1.3, 1.4, 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 8.3, 8.4_

  - [ ]* 2.2 Write property test: Grounding score is the arithmetic mean of relevance scores
    - **Property 1: Grounding score is the arithmetic mean of relevance scores**
    - Generate arrays of ScoredChunk objects (length 0–20, scores in [0,1]) and verify `computeGroundingScore` returns the arithmetic mean within floating-point tolerance; returns 0 for empty arrays
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 1.7**

  - [ ]* 2.3 Write property test: Grounding quality classification follows threshold boundaries
    - **Property 2: Grounding quality classification follows threshold boundaries**
    - Generate scores in [0,1] and verify `classifyGroundingQuality` returns `'strong'` when ≥0.7, `'moderate'` when ≥0.3 and <0.7, `'weak'` when <0.3
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 2.5, 2.6, 2.7**

  - [ ]* 2.4 Write property test: Confidence level classification follows the priority rules
    - **Property 3: Confidence level classification follows the priority rules**
    - Generate `VerificationResult` objects with varying error counts, inaccuracy counts, and grounding qualities; verify `classifyConfidenceLevel` returns the correct level per the priority rules
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4**

  - [ ]* 2.5 Write property test: Valid verification JSON is parsed correctly
    - **Property 4: Valid verification JSON is parsed correctly**
    - Generate valid JSON objects with `errors` and `inaccuracies` arrays containing items with `quote` and `explanation` strings; verify `parseVerificationResponse` preserves all items and their values
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 1.3**

  - [ ]* 2.6 Write property test: Malformed JSON defaults to empty result
    - **Property 5: Malformed JSON defaults to empty result**
    - Generate inputs that are not valid JSON objects, or objects missing `errors`/`inaccuracies` arrays; verify `parseVerificationResponse` returns zero errors and zero inaccuracies
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 1.4, 8.3**

  - [ ]* 2.7 Write property test: Malformed items within arrays are filtered out
    - **Property 6: Malformed items within arrays are filtered out**
    - Generate JSON objects with `errors` and `inaccuracies` arrays containing a mix of well-formed and malformed items; verify only items with both `quote` and `explanation` as strings are kept
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 8.4**

  - [ ]* 2.8 Write property test: VerificationResult JSON round-trip
    - **Property 7: VerificationResult JSON round-trip**
    - Generate valid `VerificationResult` objects; verify `JSON.parse(JSON.stringify(result))` produces a deeply equal object
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 8.1, 8.2**

  - [x] 2.9 Implement `verify()` async function with Cohere API call
    - Implement `verify(answer: string, chunks: ScoredChunk[], apiKey: string): Promise<VerificationResult>` — calls `CohereClientV2.chat()` with JSON Schema mode, parses response, computes grounding score, classifies confidence level
    - On API failure: catch error, log via `console.error`, return default green result with empty errors/inaccuracies
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 2.8_

  - [ ]* 2.10 Write unit tests for `verify()` function
    - Mock `CohereClientV2` to test correct prompt/schema sent
    - Test error fallback: API failure returns default green result and calls `console.error`
    - Test malformed model response handling
    - _Requirements: 1.1, 1.2, 1.4, 1.5_

- [x] 3. Checkpoint
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement UI components
  - [x] 4.1 Create `src/components/ConfidenceIcon.tsx`
    - Render inline SVG: green circle+checkmark, orange triangle+exclamation, red octagon+X, gray pulsing circle for loading (`level === null`)
    - Accept `level`, `onHoverStart`, `onHoverEnd`, `onClick` props
    - Use `theme.confidenceGreen`, `theme.confidenceOrange`, `theme.error` for colors
    - Position absolutely in top-right corner of parent
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [x] 4.2 Create `src/components/HoverTooltip.tsx`
    - Show error/inaccuracy counts and grounding quality label using `t()` for all text
    - Position relative to anchor ref, use `theme.surface` background, `theme.textPrimary` text, rounded corners
    - Include `aria-label` with the same summary text
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [x] 4.3 Create `src/components/DetailModal.tsx`
    - Render errors list (red accent), inaccuracies list (orange accent), source grounding section with score + quality label + per-chunk table
    - Focus trap while open, close on backdrop click / close button / Escape key
    - Return focus to `returnFocusRef` on close
    - Use inline styles from `theme`, rounded corners, semi-transparent backdrop
    - Use `t()` for all labels (title, section headings, close button, grounding labels)
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10_

  - [ ]* 4.4 Write property test: DetailModal renders all issues and chunk scores
    - **Property 8: DetailModal renders all issues and chunk scores**
    - Generate `VerificationResult` objects with varying errors, inaccuracies, and chunk scores; render `DetailModal` and verify every error quote/explanation, inaccuracy quote/explanation, and chunk score filename/chunkIndex/relevanceScore appears in the DOM
    - Use `fast-check` with `numRuns: 100`
    - **Validates: Requirements 5.2, 5.3, 5.6**

  - [ ]* 4.5 Write unit tests for ConfidenceIcon, HoverTooltip, and DetailModal
    - Test ConfidenceIcon renders correct SVG shape/color for each level and pulsing gray when loading
    - Test HoverTooltip shows correct text for green/orange/red, includes aria-label, shows grounding quality
    - Test DetailModal opens on orange/red click, does NOT open on green click, closes on Escape/backdrop/close button, traps focus, returns focus on close
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.7, 5.1, 5.7, 5.8, 5.9, 5.11_

- [x] 5. Checkpoint
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Integrate into pipeline and App
  - [x] 6.1 Update `src/rag/ragPipeline.ts` to pass reranked chunks through
    - Return `rerankedChunks` in the `RAGResult` from `runQuery`
    - Add `'verify'` step ID to the step callback notifications
    - _Requirements: 6.4, 6.6_

  - [x] 6.2 Update `src/components/MessageBubble.tsx` to render confidence indicator
    - Add `position: relative` to the bubble wrapper for assistant messages
    - Render `ConfidenceIcon` in the top-right corner when `message.verification !== undefined`
    - Manage hover/click state to show `HoverTooltip` and `DetailModal`
    - Do not render icon for user messages
    - _Requirements: 3.1, 5.1, 5.11_

  - [x] 6.3 Update `src/components/PipelinePanel.tsx` to include verify step
    - Add `verify` entry to `STEP_META` with icon `🔎`, label key `verifyStepLabel`, description key `verifyStepDesc`
    - _Requirements: 6.4_

  - [x] 6.4 Update `src/App.tsx` to wire async verification flow
    - After `runQuery` resolves, display assistant message immediately with `verification: null` (loading state)
    - Call `verify()` asynchronously with the answer and `result.rerankedChunks`
    - On verification complete, update the specific message's `verification` field via `setMessages`
    - Report `'verify'` step to pipeline panel via `updateStep` (loading → done/error)
    - On verification failure, set default green result and log error
    - Add `'verify'` step to `INITIAL_STEPS` array
    - _Requirements: 6.1, 6.2, 6.3, 6.5_

  - [ ]* 6.5 Write integration tests for async verification flow
    - Test message displays before verification completes, icon transitions from loading to resolved
    - Test pipeline panel shows verify step with loading → done/error statuses
    - Test `rerankedChunks` flows from pipeline to verifier without extra API call
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.6_

- [x] 7. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate the 8 correctness properties from the design using `fast-check` with minimum 100 iterations
- Unit tests validate specific examples and edge cases
- All code uses TypeScript, inline styles from the shared `theme` object, and the existing `translations` system for bilingual support
