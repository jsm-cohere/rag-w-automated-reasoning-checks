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

## Cohere Models

| Purpose | Model | Client |
|---|---|---|
| Embeddings — English (ingestion + query) | `embed-english-v3.0` | `CohereClient` |
| Embeddings — French (ingestion + query) | `embed-multilingual-v3.0` | `CohereClient` |
| Reranking | `rerank-english-v3.0` | `CohereClient` |
| Generation | `command-a-03-2025` | `CohereClientV2` |
| Verification | `command-a-03-2025` | `CohereClientV2` |

- The generator uses `CohereClientV2` with a `messages` array (`system` + `user` roles).
- The verifier uses `CohereClientV2` with JSON Schema response format (`responseFormat: { type: 'json_object', jsonSchema: {...} }`) to guarantee structured output.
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

### Confidence Indicator
- After the generator produces a response, a separate `verify()` call evaluates the answer against the source chunks
- The verifier uses `command-a-03-2025` with JSON Schema mode to return structured errors/inaccuracies
- Rerank relevance scores are used as a grounding quality signal (strong ≥0.7, moderate ≥0.3, weak <0.3)
- Confidence levels: green (no errors, <3 inaccuracies, grounding not weak), orange (≥3 inaccuracies or weak grounding), red (≥1 error)
- Weak grounding downgrades green → orange; red always wins regardless of grounding
- The verifier prompt explicitly excludes source metadata (filenames, chunk numbers) from fact-checking
- `ChatMessage.verification` lifecycle: `undefined` (not applicable), `null` (loading), `VerificationResult` (resolved)
- On verification failure, defaults to green with empty errors/inaccuracies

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
| `App.tsx` | Owns all top-level state: `messages`, `isLoading`, `traces`, `panelOpen`, `store`, `error`, `language`; orchestrates async verification after response display |
| `ChatWindow.tsx` | Accepts `isLoading` prop; renders `LoadingIndicator` inline when true |
| `MessageBubble.tsx` | Renders message content, sources, and confidence indicator (ConfidenceIcon + HoverTooltip + DetailModal) for assistant messages |
| `ConfidenceIcon.tsx` | SVG icon: green circle/orange triangle/red octagon, gray pulse when loading; positioned top-right of bubble |
| `HoverTooltip.tsx` | Shows error/inaccuracy counts and grounding quality on hover |
| `DetailModal.tsx` | Focus-trapping dialog with errors, inaccuracies, and per-chunk rerank scores |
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
│   └── vector-store-fr.json     # French store — generated by ingest, gitignored
├── scripts/
│   └── ingest.ts                # One-time ingestion script (bilingual)
├── src/
│   ├── components/
│   │   ├── App.tsx
│   │   ├── ChatWindow.tsx
│   │   ├── ConfidenceIcon.tsx
│   │   ├── DetailModal.tsx
│   │   ├── ErrorBanner.tsx
│   │   ├── HoverTooltip.tsx
│   │   ├── LanguageToggle.tsx
│   │   ├── LoadingIndicator.tsx
│   │   ├── MessageBubble.tsx
│   │   ├── PipelinePanel.tsx
│   │   ├── QueryInput.tsx
│   │   └── SourceList.tsx
│   ├── i18n/
│   │   ├── LanguageContext.tsx
│   │   └── translations.ts
│   ├── ingestion/
│   │   ├── chunker.ts
│   │   ├── cohereEmbedder.ts
│   │   └── documentParser.ts
│   ├── rag/
│   │   ├── generator.ts
│   │   ├── ragPipeline.ts
│   │   ├── reranker.ts
│   │   ├── retriever.ts
│   │   └── verifier.ts
│   ├── shared/
│   │   ├── types.ts
│   │   └── vectorStore.ts
│   └── styles/
│       └── theme.ts
├── .env                         # Gitignored — add VITE_COHERE_API_KEY here
├── .env.example
└── .gitignore
```

## Running the App

```bash
npm install
cp .env.example .env        # then add your Cohere API key
npm run ingest              # parse docs, embed, write public/vector-store.json
npm run dev                 # start Vite dev server at localhost:5173
```
