# Design Document: French Language Support

## Overview

This feature adds bilingual (English / French) support to the DefTech RAG Assistant. The implementation touches four layers:

1. **Ingestion** — `scripts/ingest.ts` splits source documents by the `fr_` filename prefix and embeds each group with the appropriate Cohere model, producing two independent vector stores.
2. **Retrieval** — `src/rag/retriever.ts` accepts a `language` parameter and selects the matching Cohere embedding model so query vectors live in the same semantic space as the stored document vectors.
3. **Pipeline** — `src/rag/ragPipeline.ts` threads `language` through to the retriever.
4. **UI** — `src/App.tsx` manages `ActiveLanguage` state, loads the correct vector store on toggle, and renders a `LanguageToggle` button in the header. A React context (`LanguageContext`) and a flat translation map (`translations.ts`) supply localised strings to every component.

The English path is entirely unchanged in behaviour; the French path is additive.

---

## Architecture

```mermaid
flowchart TD
    subgraph Browser
        A[App.tsx\nActiveLanguage state] -->|language| RP[ragPipeline.ts]
        A -->|loads on toggle| EVS[(vector-store.json)]
        A -->|loads on toggle| FVS[(vector-store-fr.json)]
        A --> LC[LanguageContext.tsx\nI18nProvider]
        LC --> LT[LanguageToggle.tsx]
        LC --> QI[QueryInput.tsx]
        LC --> PP[PipelinePanel.tsx]
        LC --> LI[LoadingIndicator.tsx]
        LC --> EB[ErrorBanner.tsx]
        RP -->|language| RTV[retriever.ts]
        RTV -->|embed-english-v3.0| CE[Cohere Embed API]
        RTV -->|embed-multilingual-v3.0| CE
    end

    subgraph Ingestion  [scripts/ingest.ts  — build-time]
        DOCS[Docs/] -->|fr_ prefix| FD[French docs]
        DOCS -->|no fr_ prefix| ED[English docs]
        ED -->|embed-english-v3.0| EVS
        FD -->|embed-multilingual-v3.0| FVS
    end
```

**Key design decision — two separate vector stores**

`embed-english-v3.0` and `embed-multilingual-v3.0` produce vectors in different semantic spaces (different weight matrices, different training objectives). Mixing chunks from both models in a single store would make cosine similarity scores meaningless at retrieval time. Keeping two stores — one per model — guarantees that every query vector is compared only against document vectors from the same embedding space.

---

## Components and Interfaces

### New files

#### `src/i18n/translations.ts`

Exports a `Translations` type and a `translations` record keyed by `'en' | 'fr'`.

```ts
export type Language = 'en' | 'fr';

export interface Translations {
  appTitle: string;
  queryPlaceholder: string;
  sendButton: string;
  searchingDocuments: string;
  pipelineActivity: string;
  semanticSearch: string;
  reranking: string;
  generatingAnswer: string;
  suggestedQuestions: string;
  askToGetStarted: string;
  storeNotFound: string;
  storeCorrupted: string;
  storeLoadFailed: string;
  missingApiKey: string;
  loadingStore: string;
  frStoreNotFound: string;
}

export const translations: Record<Language, Translations> = {
  en: { /* English strings */ },
  fr: { /* French strings */ },
};
```

Fallback logic: if a key is absent in the active language map, the provider returns the English value for that key.

#### `src/i18n/LanguageContext.tsx`

```ts
interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: keyof Translations) => string;
}

export const LanguageContext = React.createContext<LanguageContextValue>(…);
export const LanguageProvider: React.FC<{ children: React.ReactNode }> = …;
export function useLanguage(): LanguageContextValue;
```

`t(key)` looks up `translations[language][key]`, falling back to `translations['en'][key]` when missing.

#### `src/components/LanguageToggle.tsx`

```ts
// Renders two buttons: EN | FR
// Reads language and setLanguage from useLanguage()
// Highlights the active option
export const LanguageToggle: React.FC = …;
```

### Modified files

#### `src/ingestion/cohereEmbedder.ts`

```ts
// Before
export async function embedChunks(chunks: Chunk[], apiKey: string): Promise<EmbeddedChunk[]>

// After
export async function embedChunks(
  chunks: Chunk[],
  apiKey: string,
  model: string = 'embed-english-v3.0'
): Promise<EmbeddedChunk[]>
```

The `model` parameter is forwarded to every batch call to `cohere.embed(…)`.

#### `src/rag/retriever.ts`

```ts
// Before
export async function retrieve(
  query: string,
  store: VectorStore,
  apiKey: string,
  topK?: number
): Promise<ScoredChunk[]>

// After
export async function retrieve(
  query: string,
  store: VectorStore,
  apiKey: string,
  language: Language = 'en',
  topK?: number
): Promise<ScoredChunk[]>
```

Model selection inside `retrieve`:

```ts
// embed-multilingual-v3.0 is required when language === 'fr' so that the query
// embedding is produced in the same semantic space as the FrenchVectorStore,
// which was indexed using the same multilingual model. Mixing models would
// corrupt cosine similarity scores and degrade retrieval quality.
const embeddingModel =
  language === 'fr' ? 'embed-multilingual-v3.0' : 'embed-english-v3.0';
```

#### `src/rag/ragPipeline.ts`

```ts
// Before
export async function runQuery(
  query: string,
  store: VectorStore,
  apiKey: string,
  onStep?: StepCallback
): Promise<RAGResult>

// After
export async function runQuery(
  query: string,
  store: VectorStore,
  apiKey: string,
  language: Language = 'en',
  onStep?: StepCallback
): Promise<RAGResult>
```

`language` is forwarded to `retrieve(query, store, apiKey, language)`.

#### `src/App.tsx`

New state:

```ts
const [language, setLanguage] = useState<Language>('en');
const [storeLoading, setStoreLoading] = useState(true);
```

`useEffect` keyed on `language` loads the correct store path:

```ts
const storePath = language === 'fr' ? '/vector-store-fr.json' : '/vector-store.json';
```

`handleQuery` passes `language` to `runQuery`.

The component tree is wrapped in `<LanguageProvider>` and the header renders `<LanguageToggle />`.

#### `scripts/ingest.ts`

```ts
const enDocs = docs.filter(d => !d.filename.startsWith('fr_'));
const frDocs = docs.filter(d => d.filename.startsWith('fr_'));

// Embed and write English store (embed-english-v3.0)
// Embed and write French store  (embed-multilingual-v3.0)
// Log chunk counts for each output file
// Warn (do not exit) when either group is empty
```

---

## Data Models

No new persistent data structures are introduced. The existing `VectorStore` / `EmbeddedChunk` types are reused for both stores.

### `Language` type (new)

```ts
export type Language = 'en' | 'fr';
```

Defined in `src/i18n/translations.ts` and re-exported from `src/shared/types.ts` so retriever and pipeline can import it without a circular dependency.

### `Translations` interface (new)

Defined in `src/i18n/translations.ts`. Contains one string key per user-visible text element. The full key list is enumerated in the Components section above.

### `LanguageContextValue` interface (new)

```ts
interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: keyof Translations) => string;
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Translation lookup never returns undefined

*For any* valid translation key and any active language, `t(key)` SHALL return a non-empty string — either the translation for the active language or the English fallback.

**Validates: Requirements 2.5**

### Property 2: Language toggle is idempotent on the same value

*For any* `ActiveLanguage` value, setting the language to its current value SHALL leave the application state unchanged (same language, same store reference).

**Validates: Requirements 1.3, 1.4**

### Property 3: Document partitioning is exhaustive and disjoint

*For any* collection of document filenames, partitioning by the `fr_` prefix SHALL produce two groups whose union equals the original collection and whose intersection is empty.

**Validates: Requirements 5.1**

### Property 4: Embedder model forwarding

*For any* non-empty chunk list and any model string, every batch request issued by `embedChunks` SHALL use exactly the model string that was passed in.

**Validates: Requirements 6.1, 6.3**

### Property 5: Retriever model selection matches language

*For any* query and language value, the model used by `retrieve` to embed the query SHALL be `embed-english-v3.0` when `language === 'en'` and `embed-multilingual-v3.0` when `language === 'fr'`.

**Validates: Requirements 4.1, 4.2**

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| `FrenchVectorStore` not found (HTTP 404) | `App` catches `VectorStoreError`, displays `t('frStoreNotFound')` instructing the user to run `npm run ingest` |
| `EnglishVectorStore` not found | Existing behaviour preserved; error message localised via `t('storeNotFound')` |
| Vector store JSON malformed | Existing behaviour preserved; error message localised via `t('storeCorrupted')` |
| Language toggle clicked while store is loading | Query input is disabled; toggle is still interactive but the new store load replaces the in-flight one |
| No French documents found during ingestion | Warning logged to stdout; `public/vector-store-fr.json` is not written; script exits 0 |
| No English documents found during ingestion | Warning logged to stdout; `public/vector-store.json` is not written; script exits 0 |
| Missing translation key | `t(key)` falls back to the English string; no runtime error |

---

## Testing Strategy

### Unit tests

- `translations.ts` — verify every key present in the `en` map is also present in the `fr` map (catches missing translations at test time).
- `LanguageContext` — verify `t(key)` returns the correct string for each language and falls back to English for a missing key.
- `cohereEmbedder.ts` — verify the `model` parameter is forwarded correctly (mock `CohereClient`).
- `retriever.ts` — verify model selection for `'en'` and `'fr'` inputs (mock `CohereClient`).
- `ingest.ts` partitioning logic — verify `fr_`-prefix split produces correct groups.

### Property-based tests (vitest + fast-check)

Each property test runs a minimum of 100 iterations. Tests are tagged with the format:
`// Feature: french-language-support, Property N: <property text>`

- **Property 1** — Generate arbitrary `keyof Translations` values; assert `t(key)` is always a non-empty string for both `'en'` and `'fr'`.
- **Property 3** — Generate arbitrary arrays of filename strings; assert partition union equals original and intersection is empty.
- **Property 4** — Generate arbitrary chunk arrays and model strings; assert every mocked `cohere.embed` call receives the exact model string passed to `embedChunks`.
- **Property 5** — Generate arbitrary query strings and `Language` values; assert the model passed to `cohere.embed` inside `retrieve` matches the expected model for that language.

### Integration tests

- Load `vector-store-fr.json` from disk and verify it is a valid `VectorStore` (after running `npm run ingest`).
- End-to-end: toggle to French, submit a query, verify the response is non-empty and sources reference `fr_`-prefixed filenames.

### What is not property-tested

- UI rendering (React components) — snapshot tests are more appropriate.
- Vector store file I/O — integration test with the real file system.
- Cohere API responses — tested via integration tests against the live API, not PBT.
