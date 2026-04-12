# Design Document: Confidence Indicator

## Overview

The Confidence Indicator adds a post-generation verification layer to the DefTech RAG Assistant. After the generator produces a response, a new `verifier` module sends the response text and retrieved source chunks to the Cohere `command-a-03-2025` model, which returns a structured JSON assessment of factual errors and inaccuracies. The verifier also computes a grounding score from the reranker's relevance scores. These two signals — factual verification and source grounding — are combined into a three-tier confidence level (green/orange/red) displayed as a color-coded icon on each assistant message bubble.

The verification runs asynchronously after the answer is displayed, so the user sees the response immediately and the confidence icon transitions from a loading state to its resolved color. Hovering the icon shows a tooltip summary; clicking an orange or red icon opens a detail modal with the full breakdown.

All new UI text is bilingual (EN/FR) via the existing `translations` system. All styling uses inline styles from the shared `theme` object. No new dependencies are required — the feature uses the existing `CohereClientV2`, `fast-check`, `vitest`, and React stack.

## Architecture

### Data Flow

```mermaid
sequenceDiagram
    participant User
    participant App
    participant Pipeline as ragPipeline
    participant Reranker
    participant Generator
    participant Verifier
    participant CohereAPI as Cohere API

    User->>App: Submit query
    App->>Pipeline: runQuery(query, store, apiKey, language, onStep)
    Pipeline->>Reranker: rerank(query, candidates, apiKey)
    Reranker->>CohereAPI: rerank-english-v3.0
    CohereAPI-->>Reranker: scored results
    Reranker-->>Pipeline: ScoredChunk[] (with relevanceScore)
    Pipeline->>Generator: generate(query, reranked, apiKey)
    Generator->>CohereAPI: command-a-03-2025
    CohereAPI-->>Generator: answer text
    Generator-->>Pipeline: GeneratorResponse
    Pipeline-->>App: RAGResult (answer + sources + rerankedChunks)
    App->>App: Display assistant message immediately
    App->>App: Show loading pulse on ConfidenceIcon
    App->>Verifier: verify(answer, rerankedChunks, apiKey)
    Verifier->>CohereAPI: command-a-03-2025 (JSON mode)
    CohereAPI-->>Verifier: structured JSON verification
    Verifier-->>App: VerificationResult
    App->>App: Update message with VerificationResult
    App->>App: ConfidenceIcon transitions to resolved color
```

### Key Architectural Decisions

1. **Async verification after display**: The answer is shown immediately. Verification is a separate async call that updates the message state when complete. This avoids blocking the user experience.

2. **Reranked chunks passed through RAGResult**: The `RAGResult` type is extended with an optional `rerankedChunks` field so the pipeline can pass the scored chunks to the verifier without an extra API call.

3. **Cohere JSON Schema mode for structured output**: The verifier uses `CohereClientV2.chat()` with `response_format: { type: 'json_object', json_schema: {...} }` to guarantee valid JSON output. This eliminates parsing failures from free-form text.

4. **Grounding score from existing rerank scores**: The reranker already returns `ScoredChunk[]` with relevance scores. The verifier computes the arithmetic mean — no additional API call needed.

5. **Graceful degradation**: If verification fails (network error, malformed response), the system defaults to a green icon with zero errors/inaccuracies. The user still gets their answer.

## Components and Interfaces

### New Modules

#### `src/rag/verifier.ts`

The core verification module. Exports:

- `verify(answer: string, chunks: ScoredChunk[], apiKey: string): Promise<VerificationResult>` — Sends the answer and chunk texts to Command model via `CohereClientV2` with JSON Schema response format. Computes grounding score from chunk relevance scores. Returns a `VerificationResult`.

- `parseVerificationResponse(json: unknown): { errors: VerificationIssue[]; inaccuracies: VerificationIssue[] }` — Validates and parses the raw JSON from the model. Filters out malformed items. Returns empty arrays if the structure is invalid.

- `computeGroundingScore(chunks: ScoredChunk[]): number` — Computes the arithmetic mean of `chunk.score` values. Returns 0 if the array is empty.

- `classifyGroundingQuality(score: number): GroundingQuality` — Maps score to `'strong'` (≥0.7), `'moderate'` (≥0.3), or `'weak'` (<0.3).

- `classifyConfidenceLevel(result: VerificationResult): ConfidenceLevel` — Applies the classification rules: red if errors > 0, orange if inaccuracies ≥ 3 or grounding is weak, green otherwise.

#### `src/components/ConfidenceIcon.tsx`

A small inline SVG icon component. Props:

```typescript
interface ConfidenceIconProps {
  level: ConfidenceLevel | null;  // null = loading state
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onClick: () => void;
}
```

Renders:
- `null` (loading) → gray pulsing circle
- `'green'` → green circle with checkmark
- `'orange'` → orange triangle with exclamation
- `'red'` → red octagon with X

Positioned absolutely in the top-right corner of the message bubble.

#### `src/components/HoverTooltip.tsx`

A positioned overlay that appears on hover. Props:

```typescript
interface HoverTooltipProps {
  result: VerificationResult;
  level: ConfidenceLevel;
  anchorRef: React.RefObject<HTMLElement>;
  visible: boolean;
}
```

Displays error/inaccuracy counts and grounding quality label. Uses `t()` for all text. Has `aria-label` with the same summary text.

#### `src/components/DetailModal.tsx`

A focus-trapping dialog overlay. Props:

```typescript
interface DetailModalProps {
  result: VerificationResult;
  level: ConfidenceLevel;
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLElement>;
}
```

Sections:
- Errors list (red accent, `theme.error`)
- Inaccuracies list (orange accent)
- Source Grounding section: overall score + quality label + per-chunk table (filename, chunk index, relevance score)

Closes on backdrop click, close button, or Escape key. Traps focus while open. Returns focus to `returnFocusRef` on close.

### Modified Modules

#### `src/shared/types.ts`

New types added:

```typescript
export type ConfidenceLevel = 'green' | 'orange' | 'red';
export type GroundingQuality = 'strong' | 'moderate' | 'weak';

export interface VerificationIssue {
  quote: string;
  explanation: string;
}

export interface ChunkScore {
  filename: string;
  chunkIndex: number;
  relevanceScore: number;
}

export interface VerificationResult {
  errors: VerificationIssue[];
  inaccuracies: VerificationIssue[];
  groundingScore: number;
  groundingQuality: GroundingQuality;
  chunkScores: ChunkScore[];
  confidenceLevel: ConfidenceLevel;
}
```

Extended types:

```typescript
export interface RAGResult {
  answer: string;
  sources: SourceReference[];
  rerankedChunks?: ScoredChunk[];  // NEW — passed through for verifier
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceReference[];
  verification?: VerificationResult | null;  // NEW — null = loading, undefined = not applicable
  timestamp: Date;
}
```

#### `src/rag/ragPipeline.ts`

- `runQuery` returns `rerankedChunks` in the `RAGResult` so the caller can pass them to the verifier.
- A new `'verify'` step ID is added to the step callback for pipeline panel tracking.

#### `src/components/MessageBubble.tsx`

- Renders `ConfidenceIcon` in the top-right corner for assistant messages.
- Manages hover/click state to show `HoverTooltip` and `DetailModal`.
- Uses `position: relative` on the bubble wrapper to anchor the icon.

#### `src/styles/theme.ts`

New color tokens:

```typescript
export const theme = {
  // ... existing
  confidenceGreen: '#3fb950',
  confidenceOrange: '#d29922',
  // error (#f85149) already exists and is used for red
} as const;
```

Color contrast verification against `theme.surface` (#161b22):
- `#3fb950` on `#161b22` → ~5.8:1 ✓
- `#d29922` on `#161b22` → ~5.2:1 ✓
- `#f85149` on `#161b22` → ~5.5:1 ✓

All meet the 4.5:1 minimum.

#### `src/i18n/translations.ts`

New translation keys added to the `Translations` interface and both language records:

| Key | EN | FR |
|---|---|---|
| `confidenceGreen` | `"High confidence"` | `"Confiance élevée"` |
| `confidenceOrange` | `"Medium confidence"` | `"Confiance moyenne"` |
| `confidenceRed` | `"Low confidence"` | `"Confiance faible"` |
| `verificationErrors` | `"Errors"` | `"Erreurs"` |
| `verificationInaccuracies` | `"Inaccuracies"` | `"Inexactitudes"` |
| `sourceGrounding` | `"Source grounding"` | `"Ancrage des sources"` |
| `groundingStrong` | `"strong"` | `"fort"` |
| `groundingModerate` | `"moderate"` | `"modéré"` |
| `groundingWeak` | `"weak"` | `"faible"` |
| `detailModalTitle` | `"Verification Details"` | `"Détails de la vérification"` |
| `detailModalClose` | `"Close"` | `"Fermer"` |
| `verifying` | `"Verifying…"` | `"Vérification…"` |
| `verifyStepLabel` | `"Verification"` | `"Vérification"` |
| `verifyStepDesc` | `"Checking response against sources"` | `"Vérification de la réponse par rapport aux sources"` |
| `chunkScoresHeading` | `"Per-chunk relevance scores"` | `"Scores de pertinence par passage"` |
| `noIssuesFound` | `"No issues found"` | `"Aucun problème détecté"` |

#### `src/App.tsx`

- After `runQuery` resolves, displays the message immediately with `verification: null` (loading state).
- Calls `verify()` asynchronously, then updates the message's `verification` field via `setMessages`.
- Reports `'verify'` step to the pipeline panel via `updateStep`.

#### `src/components/PipelinePanel.tsx`

- Adds a `verify` entry to `STEP_META` with icon `🔎`, label key `verifyStepLabel`, and description key `verifyStepDesc`.

## Data Models

### Verifier Prompt Design

The verifier uses `CohereClientV2.chat()` with JSON Schema mode to guarantee structured output:

```typescript
const response = await cohere.chat({
  model: 'command-a-03-2025',
  messages: [
    {
      role: 'system',
      content:
        'You are a fact-checking assistant. Compare the RESPONSE against the SOURCE CHUNKS. ' +
        'Identify any errors (factually wrong statements that contradict the sources) and ' +
        'inaccuracies (imprecise or unsupported claims). Return a JSON object with "errors" ' +
        'and "inaccuracies" arrays. Each item must have a "quote" (the exact text from the ' +
        'response) and an "explanation" (why it is wrong or imprecise, referencing the source).',
    },
    {
      role: 'user',
      content: `RESPONSE:\n${answer}\n\nSOURCE CHUNKS:\n${chunkTexts}`,
    },
  ],
  response_format: {
    type: 'json_object',
    json_schema: {
      type: 'object',
      required: ['errors', 'inaccuracies'],
      properties: {
        errors: {
          type: 'array',
          items: {
            type: 'object',
            required: ['quote', 'explanation'],
            properties: {
              quote: { type: 'string' },
              explanation: { type: 'string' },
            },
          },
        },
        inaccuracies: {
          type: 'array',
          items: {
            type: 'object',
            required: ['quote', 'explanation'],
            properties: {
              quote: { type: 'string' },
              explanation: { type: 'string' },
            },
          },
        },
      },
    },
  },
});
```

### Confidence Classification Algorithm

```
function classifyConfidenceLevel(result):
  if result.errors.length >= 1:
    return 'red'
  if result.inaccuracies.length >= 3:
    return 'orange'
  if result.groundingQuality === 'weak':
    return 'orange'    // downgrade from green
  return 'green'
```

### Grounding Quality Thresholds

```
function classifyGroundingQuality(score):
  if score >= 0.7: return 'strong'
  if score >= 0.3: return 'moderate'
  return 'weak'
```

### State Flow in ChatMessage

```
verification field lifecycle:
  undefined  → message has no verification (user messages, pre-feature messages)
  null       → verification is in progress (loading pulse shown)
  VerificationResult → verification complete (resolved icon shown)
```


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Grounding score is the arithmetic mean of relevance scores

*For any* non-empty array of `ScoredChunk` objects with relevance scores in [0, 1], `computeGroundingScore` SHALL return a value equal to the arithmetic mean of those scores (within floating-point tolerance). For an empty array, it SHALL return 0.

**Validates: Requirements 1.7**

### Property 2: Grounding quality classification follows threshold boundaries

*For any* grounding score in [0, 1], `classifyGroundingQuality` SHALL return `'strong'` when score ≥ 0.7, `'moderate'` when 0.3 ≤ score < 0.7, and `'weak'` when score < 0.3.

**Validates: Requirements 2.5, 2.6, 2.7**

### Property 3: Confidence level classification follows the priority rules

*For any* `VerificationResult`, `classifyConfidenceLevel` SHALL return:
- `'red'` when errors.length ≥ 1 (regardless of inaccuracies or grounding),
- `'orange'` when errors.length === 0 and inaccuracies.length ≥ 3 (regardless of grounding),
- `'orange'` when errors.length === 0 and inaccuracies.length < 3 and groundingQuality === 'weak',
- `'green'` when errors.length === 0 and inaccuracies.length < 3 and groundingQuality is 'strong' or 'moderate'.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

### Property 4: Valid verification JSON is parsed correctly

*For any* valid JSON object containing `errors` and `inaccuracies` arrays where each item has `quote` and `explanation` string fields, `parseVerificationResponse` SHALL return a result with the same number of errors and inaccuracies, each preserving the original `quote` and `explanation` values.

**Validates: Requirements 1.3**

### Property 5: Malformed JSON defaults to empty result

*For any* input that is not a valid JSON object, or is a JSON object missing the required `errors` or `inaccuracies` array fields, `parseVerificationResponse` SHALL return a default result with zero errors and zero inaccuracies.

**Validates: Requirements 1.4, 8.3**

### Property 6: Malformed items within arrays are filtered out

*For any* JSON object containing `errors` and `inaccuracies` arrays where some items are missing the required `quote` or `explanation` fields, `parseVerificationResponse` SHALL include only the well-formed items (those with both `quote` and `explanation` as strings) and discard the rest.

**Validates: Requirements 8.4**

### Property 7: VerificationResult JSON round-trip

*For any* valid `VerificationResult` object, serializing it with `JSON.stringify` and then parsing with `JSON.parse` SHALL produce a deeply equal object.

**Validates: Requirements 8.1, 8.2**

### Property 8: DetailModal renders all issues and chunk scores

*For any* `VerificationResult` containing errors, inaccuracies, and chunk scores, the `DetailModal` component SHALL render every error's quote and explanation, every inaccuracy's quote and explanation, and every chunk score's filename, chunk index, and relevance score in the DOM.

**Validates: Requirements 5.2, 5.3, 5.6**

## Error Handling

### Verification API Failure

- If the `CohereClientV2.chat()` call throws (network error, timeout, 5xx), the `verify` function catches the error, logs it via `console.error`, and returns a default `VerificationResult` with empty errors/inaccuracies, grounding score 0, quality `'weak'`, empty chunk scores, and confidence level `'green'`.
- The App displays the message with a green icon. The pipeline panel shows the verify step as `'error'`.

### Malformed Model Response

- If the model returns JSON that doesn't match the expected schema (despite JSON Schema mode), `parseVerificationResponse` returns empty arrays. The grounding score is still computed from the chunk scores.
- If individual items in the errors/inaccuracies arrays are malformed (missing `quote` or `explanation`), they are silently filtered out. Only well-formed items are included.

### Empty Chunks Array

- If `rerankedChunks` is empty (edge case), `computeGroundingScore` returns 0, grounding quality is `'weak'`, and the confidence level may be downgraded to orange.

### Verification Timeout

- No explicit timeout is set on the verification call. The Cohere SDK's default timeout applies. If it times out, it's caught by the same error handler as network failures.

### Race Conditions

- If the user sends a new query while verification is in progress for a previous message, each verification updates only its corresponding message (matched by message ID). There is no cancellation — both verifications run to completion independently.

## Testing Strategy

### Property-Based Tests (fast-check, minimum 100 iterations each)

The following pure-logic modules are tested with property-based tests using `fast-check`:

| Property | Module Under Test | What Varies |
|---|---|---|
| P1: Grounding score mean | `computeGroundingScore` | Array of scores (length 0–20, values 0–1) |
| P2: Grounding quality thresholds | `classifyGroundingQuality` | Score values across [0, 1] |
| P3: Confidence level rules | `classifyConfidenceLevel` | Error count, inaccuracy count, grounding quality |
| P4: Valid JSON parsing | `parseVerificationResponse` | Random valid JSON with varying arrays |
| P5: Malformed JSON defaults | `parseVerificationResponse` | Random malformed/incomplete JSON |
| P6: Malformed item filtering | `parseVerificationResponse` | Arrays mixing valid and invalid items |
| P7: JSON round-trip | `VerificationResult` type | Random complete VerificationResult objects |
| P8: Modal renders all data | `DetailModal` component | Random VerificationResults with varying content |

Each property test is tagged with: `Feature: confidence-indicator, Property {N}: {title}`

Library: `fast-check` (already in devDependencies)
Runner: `vitest` with `--run` flag
Minimum iterations: 100 per property

### Unit Tests (example-based)

| Area | Tests |
|---|---|
| `ConfidenceIcon` | Renders correct SVG shape/color for each level; renders pulsing gray when loading |
| `HoverTooltip` | Shows correct text for green/orange/red; includes aria-label; shows grounding quality |
| `DetailModal` | Opens on orange/red click; does NOT open on green click; closes on Escape, backdrop click, close button; traps focus; returns focus on close |
| `MessageBubble` | Renders icon when verification present; no icon for user messages |
| Translations | All new keys present in both EN and FR; tooltip/modal text switches on language change |
| Verifier API call | Correct prompt and schema sent to CohereClientV2 (mocked) |
| Error fallback | API failure → default green; console.error called |

### Integration Tests

| Area | Tests |
|---|---|
| App async flow | Message displays before verification completes; icon transitions from loading to resolved |
| Pipeline panel | Verify step appears with loading → done/error statuses |
| RAGResult passthrough | `rerankedChunks` flows from pipeline to verifier without extra API call |
