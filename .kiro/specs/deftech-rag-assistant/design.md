# Design Document: DefTech RAG Assistant

## Overview

The DefTech RAG Assistant is a browser-based chat application that lets staff query local defence documents (PDF and DOCX) using Retrieval-Augmented Generation. The system has two distinct runtime modes:

1. **Ingestion** — a one-time Node.js script (`scripts/ingest.ts`) that parses documents, generates embeddings via Cohere, and writes a local `public/vector-store.json` file.
2. **Chat** — a Vite + React TypeScript SPA that loads the vector store at startup, accepts natural-language queries, retrieves and reranks relevant chunks, and generates answers via Cohere's Command model — all from the browser with no backend server.

### Key Design Decisions

- **No backend**: Eliminates infrastructure complexity; Cohere SDK works in both Node.js and browser environments.
- **JSON vector store in `public/`**: Served statically by Vite; loaded via `fetch()` in the browser.
- **Cosine similarity in-browser**: Pure TypeScript, no WASM or native dependencies.
- **`pdf-parse` + `mammoth`**: Lightweight Node.js libraries for PDF and DOCX extraction (ingestion only).
- **Cohere models**: `embed-english-v3.0` for embeddings, `rerank-english-v3.0` for reranking, `command-a-03-2025` for generation (via `CohereClientV2`).
- **`SourceReference` carries chunk text**: Each citation includes the raw chunk text so the UI can render expandable source accordions without a second lookup.
- **Pipeline step callbacks**: `runQuery` accepts an `onStep` callback so the UI can reflect real-time progress without coupling the pipeline to React state.

---

## Architecture

```mermaid
graph TD
    subgraph Ingestion ["Ingestion (Node.js — run once)"]
        A[Docs/*.pdf, *.docx] --> B[DocumentParser]
        B --> C[Chunker]
        C --> D[CohereEmbedder]
        D --> E[public/vector-store.json]
    end

    subgraph Chat ["Chat App (Browser — Vite + React)"]
        F[Chat UI] --> G[RAGPipeline]
        G -->|onStep callback| P[PipelinePanel]
        G --> H[VectorStoreLoader]
        H --> E
        G --> I[Retriever]
        I --> J[Reranker]
        J --> K[Generator]
        K --> F
        F --> Q[QueryInput + SuggestedQuestions]
        F --> S[SourceList accordion]
    end

    D -.->|Cohere embed API| CohereAPI[(Cohere API)]
    I -.->|Cohere embed API| CohereAPI
    J -.->|Cohere rerank API| CohereAPI
    K -.->|Cohere chat API| CohereAPI
```

### Data Flow

1. **Ingestion**: `ingest.ts` reads all `.pdf`/`.docx` files → extracts text → splits into overlapping chunks → embeds each chunk → writes `public/vector-store.json`.
2. **Query**: User types or selects a suggested question → `RAGPipeline` fires `onStep` callbacks at each stage → embeds query → cosine similarity search (top 20) → Cohere rerank (top 5) → Cohere chat generates answer → response with source citations displayed in chat; pipeline steps shown in `PipelinePanel`.

---

## Components and Interfaces

### 1. DocumentParser (`src/ingestion/documentParser.ts`)

```typescript
interface ParsedDocument {
  filename: string;
  text: string;
}

function parseDocuments(docsDir: string): Promise<ParsedDocument[]>
```

- Uses `pdf-parse` for `.pdf` files.
- Uses `mammoth.extractRawText()` for `.docx` files.
- Skips unsupported file types with `console.warn`.

### 2. Chunker (`src/ingestion/chunker.ts`)

```typescript
function chunkText(text: string, filename: string, maxTokens?: number, overlapTokens?: number): Chunk[]
```

- Default `maxTokens = 500`, `overlapTokens = 50`.
- Token approximation: 1 token ≈ 4 characters.
- Step size = `(maxTokens - overlapTokens) * 4` characters.

### 3. CohereEmbedder (`src/ingestion/cohereEmbedder.ts`)

```typescript
function embedChunks(chunks: Chunk[], apiKey: string): Promise<EmbeddedChunk[]>
```

- Model: `embed-english-v3.0`, `inputType: 'search_document'`.
- Batches in groups of 96 (Cohere per-request limit).

### 4. VectorStore (`src/shared/vectorStore.ts`)

```typescript
function saveVectorStore(store: VectorStore, filePath: string): Promise<void>  // Node.js only
function loadVectorStore(filePath: string): Promise<VectorStore>               // Node.js or browser
```

- `saveVectorStore`: uses `fs.promises.writeFile` (ingestion script).
- `loadVectorStore`: detects environment via `typeof window === 'undefined'`; uses `fs` in Node, `fetch()` in browser.
- Throws `VectorStoreError` for missing or malformed files in both environments.

### 5. Retriever (`src/rag/retriever.ts`)

```typescript
function cosineSimilarity(a: number[], b: number[]): number
function retrieve(query: string, store: VectorStore, apiKey: string, topK?: number): Promise<ScoredChunk[]>
```

- Embeds query with `inputType: 'search_query'`.
- Returns top `topK` (default 20) chunks sorted by descending cosine similarity.

### 6. Reranker (`src/rag/reranker.ts`)

```typescript
function rerank(query: string, candidates: ScoredChunk[], apiKey: string, topN?: number): Promise<ScoredChunk[]>
```

- Model: `rerank-english-v3.0`.
- Returns top `topN` (default 5) in reranked order.
- Falls back to top 5 cosine-sorted candidates on API failure.

### 7. Generator (`src/rag/generator.ts`)

```typescript
function generate(query: string, chunks: ScoredChunk[], apiKey: string): Promise<GeneratorResponse>
```

- Uses `CohereClientV2` with model `command-a-03-2025`.
- Sends `system` + `user` messages via the v2 chat API (`messages` array).
- Each `SourceReference` in the response includes `filename`, `chunkIndex`, and `text` (the raw chunk content).

### 8. RAGPipeline (`src/rag/ragPipeline.ts`)

```typescript
type StepCallback = (stepId: string, status: StepStatus, detail?: string) => void;

function runQuery(query: string, store: VectorStore, apiKey: string, onStep?: StepCallback): Promise<RAGResult>
```

- Fires `onStep('embed', 'loading')` → retrieves → fires `onStep('embed', 'done', '20 candidates found')`.
- Fires `onStep('rerank', 'loading')` → reranks → fires `onStep('rerank', 'done', 'Top 5 chunks selected')`.
- Fires `onStep('generate', 'loading')` → generates → fires `onStep('generate', 'done', 'Answer generated')`.

### 9. Chat UI (`src/components/`)

| Component | Responsibility |
|---|---|
| `App.tsx` | Root; loads vector store; manages messages, loading, traces, panel state |
| `ChatWindow.tsx` | Scrollable conversation history; renders `LoadingIndicator` inline when `isLoading` |
| `MessageBubble.tsx` | Single user or assistant message bubble |
| `SourceList.tsx` | Accordion list of `SourceReference` items; each expands to show raw chunk text |
| `QueryInput.tsx` | Text input + submit button + suggested questions dropdown |
| `LoadingIndicator.tsx` | Animated gradient spinner with "Searching documents…" label |
| `ErrorBanner.tsx` | Styled error alert with hover effect |
| `PipelinePanel.tsx` | Collapsible right sidebar showing per-query pipeline step traces |

---

## Data Models

### Shared Types (`src/shared/types.ts`)

```typescript
interface SourceReference {
  filename: string;
  chunkIndex: number;
  text?: string;          // raw chunk text, populated by Generator
}

interface EmbeddedChunk {
  text: string;
  embedding: number[];
  source: SourceReference;
}

interface ScoredChunk extends EmbeddedChunk {
  score: number;
}

interface VectorStore {
  version: string;
  createdAt: string;
  chunks: EmbeddedChunk[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceReference[];
  timestamp: Date;
}

type StepStatus = 'pending' | 'loading' | 'done' | 'error';

interface PipelineStep {
  id: string;       // 'embed' | 'rerank' | 'generate'
  label: string;
  detail?: string;
  status: StepStatus;
}

interface QueryTrace {
  id: string;
  querySnippet: string;   // first 7 words of the query
  steps: PipelineStep[];
}
```

### VectorStore JSON Schema

```json
{
  "version": "1.0",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "chunks": [
    {
      "text": "...",
      "embedding": [0.123, -0.456],
      "source": {
        "filename": "deftech_field_comms_manual.docx",
        "chunkIndex": 0
      }
    }
  ]
}
```

### Environment Variables (`.env`)

```
VITE_COHERE_API_KEY=your-api-key-here
```

The `VITE_` prefix exposes the variable to the Vite browser bundle via `import.meta.env`.

---

## UI Layout

```
┌─────────────────────────────────────────────────────┬──────────────┐
│  Header: DefTech RAG Assistant (gradient title)      │              │
├─────────────────────────────────────────────────────┤  Pipeline    │
│                                                     │  Panel       │
│  ChatWindow (flex: 1, scrollable)                   │  (≤280px,    │
│  ┌─────────────────────────────────────────────┐   │  collapsible)│
│  │ User bubble (right, teal gradient)          │   │              │
│  │ Assistant bubble (left, dark card)          │   │  ⚡ Query 1  │
│  │   └─ Sources accordion                      │   │  ├─ 🔍 ✓    │
│  │        └─ expanded: raw chunk text          │   │  ├─ ⚖️ ✓    │
│  │ [Loading spinner while in-flight]           │   │  └─ ✍️ ✓    │
│  └─────────────────────────────────────────────┘   │              │
├─────────────────────────────────────────────────────┤              │
│  QueryInput                                         │              │
│  ┌──────────────────────────────────┐ [Send]        │              │
│  │ Suggested questions dropdown ↑  │               │              │
│  └──────────────────────────────────┘               │              │
└─────────────────────────────────────────────────────┴──────────────┘
```

---

## Correctness Properties

Property-based testing uses **fast-check** via Vitest.

### Property 1: Chunk size invariant
Every chunk produced by `chunkText` SHALL have `text.length ≤ maxTokens * 4`.
**Validates: Requirement 1.4**

### Property 2: Chunk overlap invariant
For texts producing ≥2 chunks, the suffix of chunk *n* and prefix of chunk *n+1* SHALL share exactly `overlapTokens * 4` characters.
**Validates: Requirement 1.4**

### Property 3: Source reference completeness
Every chunk SHALL carry the correct filename and a unique sequential `chunkIndex` starting at 0.
**Validates: Requirement 1.5**

### Property 4: Vector store round-trip
Serialising and deserialising any `EmbeddedChunk[]` SHALL produce a structurally equal array.
**Validates: Requirement 2.2**

### Property 5: Cosine similarity bounds
`cosineSimilarity(a, b)` SHALL return a value in [-1, 1] for any non-zero vectors.
**Validates: Requirement 3.2**

### Property 6: Cosine similarity symmetry
`cosineSimilarity(a, b) === cosineSimilarity(b, a)` for any non-zero vectors.
**Validates: Requirement 3.2**

### Property 7: Retrieval ranking correctness
`retrieve` SHALL return the top 20 chunks by cosine similarity in descending order.
**Validates: Requirement 3.3**

### Property 8: Reranker top-N selection
`rerank` SHALL return exactly 5 chunks in the order provided by the Cohere rerank response.
**Validates: Requirement 4.2**

### Property 9: Generator source reference propagation
`generate` SHALL include a `SourceReference` (with `text`) for every input chunk.
**Validates: Requirement 5.4**

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| Vector store file missing at startup | `ErrorBanner`: "Vector store not found. Please run `npm run ingest` first." |
| Vector store JSON malformed | `ErrorBanner`: "Vector store is corrupted. Please re-run `npm run ingest`." |
| `VITE_COHERE_API_KEY` missing or empty | `ErrorBanner`: "Missing API key. Please set VITE_COHERE_API_KEY in your .env file." App halts. |
| Cohere embed API failure (query time) | Error message shown as assistant message in chat. |
| Cohere rerank API failure | Logged to console; fallback to top-5 cosine similarity results; pipeline step marked error. |
| Cohere chat API failure | Error message shown as assistant message; pipeline step marked error. |
| Unsupported file type in `Docs/` | `console.warn` during ingestion; file skipped; ingestion continues. |
| Empty `Docs/` folder | Ingestion script exits with a clear error message. |
