---
inclusion: manual
---

# DefTech RAG Assistant — Project Steering

## Stack

- **Language**: TypeScript throughout (frontend and ingestion script)
- **Frontend**: React 18 + Vite, no UI library — inline styles only using the shared `theme` object
- **RAG pipeline**: runs entirely in the browser; no backend server
- **Ingestion**: standalone Node.js script (`scripts/ingest.ts`) run once via `npm run ingest`
- **Testing**: Vitest + React Testing Library + fast-check for property-based tests
- **Automated Reasoning**: Z3 SMT solver (WASM) loaded in-browser for formal verification

## Cohere Models

| Purpose | Model | Client |
|---|---|---|
| Embeddings — English (ingestion + query) | `embed-english-v3.0` | `CohereClient` |
| Embeddings — French (ingestion + query) | `embed-multilingual-v3.0` | `CohereClient` |
| Reranking | `rerank-english-v3.0` | `CohereClient` |
| Generation | `command-a-03-2025` | `CohereClientV2` |
| Verification (LLM-as-judge fallback) | `command-a-03-2025` | `CohereClientV2` |
| Translation (automated reasoning) | `command-a-03-2025` | `CohereClientV2` |
| Policy Authoring CLI | `command-a-03-2025` | `CohereClientV2` |

- The generator uses `CohereClientV2` with a `messages` array (`system` + `user` roles).
- The verifier (LLM-as-judge) uses `CohereClientV2` with JSON Schema response format (`responseFormat: { type: 'json_object', jsonSchema: {...} }`) to guarantee structured output.
- The translator uses `CohereClientV2` with JSON Schema response format, running 3 parallel calls per verification for multi-run agreement.
- The embedder and reranker use `CohereClient` (v1 SDK).

## Key Conventions

### API Key
- Stored in `.env` as `VITE_COHERE_API_KEY`
- Accessed in the browser via `import.meta.env.VITE_COHERE_API_KEY`
- Accessed in the ingestion script via `process.env.VITE_COHERE_API_KEY` (loaded by `dotenv`)
- Never hardcode; `.env` is gitignored

### Vector Store
- English store written to `public/vector-store.json` (embedded with `embed-english-v3.0`)
- French store written to `public/vector-store-fr.json` (embedded with `embed-multilingual-v3.0`)
- Loaded in the browser via `fetch('/vector-store.json')` or `fetch('/vector-store-fr.json')` depending on active language
- Both store files are gitignored
- `loadVectorStore` detects environment (`typeof window === 'undefined'`) and uses `fs` or `fetch` accordingly

### SourceReference
- Always carries `filename`, `chunkIndex`, and `text` (raw chunk content)
- The `text` field is populated by the Generator so the UI can render source accordions without a second lookup

### Pipeline Step Callbacks
- `runQuery` accepts an optional `onStep: StepCallback` parameter
- Step IDs: `'embed'`, `'rerank'`, `'generate'`, `'verify'`
- Statuses: `'pending'` | `'loading'` | `'done'` | `'error'`
- `App.tsx` creates a `QueryTrace` per query and updates it via `setTraces` in the callback
- The `'verify'` step runs asynchronously after the answer is displayed — it does not block the response

### Confidence Indicator & Automated Reasoning Verdict
- After the generator produces a response, a separate `verify()` call evaluates the answer
- When a `PolicyFile` is loaded (from `public/policy.json`), the automated reasoning pipeline runs:
  1. **Translation:** Cohere Command extracts variable assignments (claims) from the answer only (not chunks) via 3 parallel runs
  2. **Agreement check:** Multi-run confidence score computed; if below 0.3 threshold → LOW_CONFIDENCE
  3. **SMT validation:** Z3 checks each policy rule individually against the claims → VALID or INVALID
- When no PolicyFile is available, or Z3 fails to initialize, the LLM-as-judge fallback runs
- Verdict-based confidence levels: VALID → green, INVALID → red, LOW_CONFIDENCE → orange
- Legacy LLM-as-judge levels: green (no errors, <3 inaccuracies, grounding not weak), orange (≥3 inaccuracies or weak grounding), red (≥1 error)
- `ChatMessage.verification` lifecycle: `undefined` (not applicable), `null` (loading), `VerificationResult` (resolved)
- On verification failure, defaults to green with empty errors/inaccuracies

## Automated Reasoning Verification

### Pipeline Overview

The automated reasoning pipeline replaces the LLM-as-judge with a two-phase approach:

1. **Offline: Policy Authoring** — `scripts/author-policy.ts` uses Cohere Command to extract typed variables and business rules from source documents into a draft `PolicyFile` JSON. A human reviews and freezes it as `public/policy.json`.

2. **Runtime: Per-Query Verification** — When `policy.json` is loaded:
   - `translator.ts` sends only the answer text to Cohere Command (×3 runs) to extract variable assignments as claims
   - Multi-run agreement is computed; below 0.3 threshold → LOW_CONFIDENCE early exit
   - `smtValidator.ts` loads Z3 WASM in-browser and checks each policy rule individually against the claims
   - Result: VALID (all rules satisfied), INVALID (one or more rules contradicted), or LOW_CONFIDENCE

### Key Design Choices

- **Answer-only translation:** Source chunks are NOT sent to the translation model to avoid false positives from chunk metadata
- **Per-rule checking:** Each rule is checked in its own Z3 solver instance; rules whose variables have no assignments are skipped
- **String-encoded values:** Cohere JSON schema uses strings for all values; coerced back to correct types after parsing
- **Premises always empty:** Only claims (from the answer) are extracted; premises array is always `[]`
- **Deduplication:** Each variable appears at most once in the output
- **Multilingual:** Translation prompt matches meaning regardless of answer language

### Z3 Browser Loading

- Z3 WASM files (`z3-built.js`, `z3-built.wasm`) are copied from `node_modules` to `public/`
- Loaded via dynamic `<script>` tag from `/z3-built.js`
- Requires `global` polyfill: `globalThis.global = globalThis`
- Requires CORS headers for SharedArrayBuffer (configured in `vite.config.ts`):
  ```
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  ```

### Policy File

The frozen policy (`public/policy.json`) contains 5 variables and 5 rules matching DefTech documents:
- Variables: `networkReadinessLevelCount`, `nrl4RequiresFallback`, `nrl3RequiresPriorityTraffic`, `planningStageCount`, `branchCount`
- Each variable has a `description` field for human-readable display in the UI
- Rules use a simple expression language: comparisons, logical operators, implications

## Bilingual Architecture

The app supports English and French via a two-vector-store design.

### Two Vector Stores
- `public/vector-store.json` — English chunks, embedded with `embed-english-v3.0`
- `public/vector-store-fr.json` — French chunks, embedded with `embed-multilingual-v3.0`
- The two models produce vectors in different semantic spaces, so stores must be kept separate to preserve cosine similarity accuracy

### French Document Convention
- French source documents in `Docs/` are identified by the `fr_` filename prefix (e.g., `fr_deftech_manuel_communications_terrain.pdf`)
- All other documents are treated as English
- `scripts/ingest.ts` partitions docs by this prefix and writes two separate stores

### `Language` Type
- Defined as `'en' | 'fr'` in `src/shared/types.ts`
- Re-exported from `src/i18n/translations.ts`
- Used by `retriever.ts`, `ragPipeline.ts`, and `App.tsx` to thread language through the stack

### I18n Infrastructure
- `LanguageContext` (in `src/i18n/LanguageContext.tsx`) provides `language`, `setLanguage`, and `t()` to all components
- `t(key)` looks up `translations[language][key]`, falling back to `translations['en'][key]` when missing
- Translation keys are defined in the `Translations` interface in `src/i18n/translations.ts`
- For array-based content (e.g., suggested questions), use `Record<Language, string[]>` keyed by language instead of `t()`
- Full EN/FR translations exist for all automated reasoning UI strings (verdict labels, explanations, rule labels, etc.)

### Model Selection at Query Time
- `retriever.ts` selects the embedding model based on the active language:
  - `'en'` → `embed-english-v3.0`
  - `'fr'` → `embed-multilingual-v3.0`
- `ragPipeline.ts` passes `language` through to `retrieve()`

## UI Design System

All colours come from `src/styles/theme.ts`:

```typescript
{
  bg: '#0d1117',
  surface: '#161b22',
  accentGradient: 'linear-gradient(135deg, #00b4d8, #0077b6)',
  textPrimary: '#e6edf3',
  textSecondary: '#8b949e',
  border: '#30363d',
  error: '#f85149',
  confidenceGreen: '#3fb950',
  confidenceOrange: '#d29922',
}
```

- Rounded corners on all interactive elements
- Gradient on submit button and user message bubbles
- Minimum 4.5:1 contrast ratio
- Hover effects on all clickable elements (brightness filter or background shift)
- Dark navy theme throughout

## Component Responsibilities

| Component | Notes |
|---|---|
| `App.tsx` | Owns all top-level state: `messages`, `isLoading`, `traces`, `panelOpen`, `store`, `error`, `language`, `policy`; loads `policy.json` from `public/` on startup; orchestrates async verification after response display |
| `ChatWindow.tsx` | Accepts `isLoading` prop; renders `LoadingIndicator` inline when true |
| `MessageBubble.tsx` | Renders message content, sources, and confidence indicator (ConfidenceIcon + HoverTooltip + DetailModal) for assistant messages |
| `ConfidenceIcon.tsx` | SVG icon: green circle/orange triangle/red octagon, gray pulse when loading; positioned top-right of bubble |
| `HoverTooltip.tsx` | When automated reasoning ran: shows verdict label + rule counts (supporting/contradicting). Legacy path: shows error/inaccuracy counts and grounding quality on hover |
| `DetailModal.tsx` | Focus-trapping dialog. When automated reasoning ran: verdict badge (VALID green / INVALID red / LOW_CONFIDENCE orange), confidence % only for LOW_CONFIDENCE, policy rules checklist (✓/✗ for evaluated rules, skipped rules hidden), counterexample for INVALID, collapsible extracted facts with variable descriptions. Always shows: errors, inaccuracies, per-chunk rerank scores |
| `SourceList.tsx` | Accordion; each item expands to show `source.text` |
| `QueryInput.tsx` | Suggested questions dropdown on focus (bilingual — `Record<Language, string[]>`); filters on type; submits on click or Enter |
| `PipelinePanel.tsx` | Collapsible to 40px strip; auto-opens on new query; traces in reverse chronological order |
| `LanguageToggle.tsx` | Renders EN / FR buttons; reads `language` and `setLanguage` from `useLanguage()` |
| `LanguageProvider` | Wraps component tree; supplies `language`, `setLanguage`, and `t()` via React context |

## File Structure

```
├── Docs/                        # Source documents (PDF, DOCX) — not committed
│                                # French docs use fr_ prefix (e.g., fr_deftech_...)
├── public/
│   ├── vector-store.json        # English store — generated by ingest, gitignored
│   ├── vector-store-fr.json     # French store — generated by ingest, gitignored
│   ├── policy.json              # Frozen policy file (5 variables, 5 rules)
│   ├── z3-built.js              # Z3 WASM loader — copied from node_modules
│   └── z3-built.wasm            # Z3 WASM binary — copied from node_modules
├── scripts/
│   ├── ingest.ts                # One-time ingestion script (bilingual)
│   └── author-policy.ts         # Policy authoring CLI (tsx-based)
├── src/
│   ├── components/
│   │   ├── ChatWindow.tsx
│   │   ├── ConfidenceIcon.tsx
│   │   ├── DetailModal.tsx       # Extended: verdict badge, rule checklist, extracted facts
│   │   ├── ErrorBanner.tsx
│   │   ├── HoverTooltip.tsx      # Extended: verdict + rule counts for automated reasoning
│   │   ├── LanguageToggle.tsx
│   │   ├── LoadingIndicator.tsx
│   │   ├── MessageBubble.tsx
│   │   ├── PipelinePanel.tsx
│   │   ├── QueryInput.tsx
│   │   └── SourceList.tsx
│   ├── i18n/
│   │   ├── LanguageContext.tsx
│   │   └── translations.ts      # Full EN/FR translations for automated reasoning strings
│   ├── ingestion/
│   │   ├── chunker.ts
│   │   ├── cohereEmbedder.ts
│   │   └── documentParser.ts
│   ├── rag/
│   │   ├── generator.ts
│   │   ├── ragPipeline.ts
│   │   ├── reranker.ts
│   │   ├── retriever.ts
│   │   ├── translator.ts        # NEW: answer-only LLM translation, multi-run agreement
│   │   ├── smtValidator.ts       # NEW: Z3 browser loading, per-rule checking, expression parser
│   │   └── verifier.ts          # MODIFIED: optional PolicyFile, routing, SMTResult mapping
│   ├── shared/
│   │   ├── types.ts             # Extended: verdict, policyUsed, rawAssignments fields
│   │   ├── policySchema.ts      # NEW: Variable, Rule, PolicyFile, SMTResult interfaces
│   │   └── vectorStore.ts
│   ├── styles/
│   │   └── theme.ts
│   └── test/
│       ├── setup.ts
│       └── smtValidator.basic.test.ts
├── architecture/
│   ├── system-architecture.drawio
│   └── aws-architecture.drawio
├── .env                         # Gitignored — add VITE_COHERE_API_KEY here
├── .env.example
├── vite.config.ts               # CORS headers for Z3 SharedArrayBuffer
└── .gitignore
```

## Running the App

```bash
npm install
cp .env.example .env        # then add your Cohere API key
npm run ingest              # parse docs, embed, write public/vector-store.json
npm run dev                 # start Vite dev server at localhost:5173
```

Note: The Vite dev server is configured with CORS headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) required by Z3's SharedArrayBuffer usage. These headers are set in `vite.config.ts`.
