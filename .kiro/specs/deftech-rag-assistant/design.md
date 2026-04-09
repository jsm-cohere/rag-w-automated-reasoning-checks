# Design Document: DefTech RAG Assistant

## Overview

The DefTech RAG Assistant is a browser-based chat application that lets staff query local defence documents (PDF and DOCX) using Retrieval-Augmented Generation. The system has two distinct runtime modes:

1. **Ingestion** — a one-time Node.js script (`scripts/ingest.ts`) that parses documents, generates embeddings via Cohere, and writes a local `vector-store.json` file.
2. **Chat** — a Vite + React TypeScript SPA that loads the vector store at startup, accepts natural-language queries, retrieves and reranks relevant chunks, and generates answers via Cohere's Command model — all from the browser.

There is no backend server. All Cohere API calls are made directly from the browser (or from the ingestion script in Node.js). Sensitive documents never leave the local machine except for the text chunks sent to Cohere during embedding, reranking, and generation.

### Key Design Decisions

- **No backend**: Eliminates infrastructure complexity; Cohere SDK works in both Node.js and browser environments.
- **JSON vector store**: Sufficient for the document corpus size; avoids the need for a vector database.
- **Cosine similarity in-browser**: Pure TypeScript, no WASM or native dependencies.
- **`pdf-parse` + `mammoth`**: Lightweight, well-maintained Node.js libraries for PDF and DOCX extraction respectively.
- **Cohere models**: `embed-english-v3.0` for embeddings, `rerank-english-v3` for reranking, `command-r-plus` for generation.

---

## Architecture

```mermaid
graph TD
    subgraph Ingestion ["Ingestion (Node.js — run once)"]
        A[Docs/*.pdf, *.docx] --> B[DocumentParser]
        B --> C[Chunker]
        C --> D[CohereEmbedder]
        D --> E[vector-store.json]
    end

    subgraph Chat ["Chat App (Browser — Vite + React)"]
        F[Chat UI] --> G[RAGPipeline]
        G --> H[VectorStoreLoader]
        H --> E
        G --> I[Retriever]
        I --> J[Reranker]
        J --> K[Generator]
        K --> F
    end

    D -.->|Cohere embed API| CohereAPI[(Cohere API)]
    I -.->|Cohere embed API| CohereAPI
    J -.->|Cohere rerank API| CohereAPI
    K -.->|Cohere chat API| CohereAPI
```

### Data Flow

1. **Ingestion**: `ingest.ts` reads all `.pdf`/`.docx` files → extracts text → splits into overlapping chunks → embeds each chunk → writes `vector-store.json`.
2. **Query**: User types query → `RAGPipeline` embeds query → computes cosine similarity against all stored embeddings → takes top 20 → reranks to top 5 → generates answer with source citations → displays in chat UI.

---

## Components and Interfaces

### 1. DocumentParser (`src/ingestion/documentParser.ts`)

Responsible for reading files from the `Docs/` directory and extracting raw text.

```typescript
interface ParsedDocument {
  filename: string;
  text: string;
}

function parseDocuments(docsDir: string): Promise<ParsedDocument[]>
```

- Uses `pdf-parse` for `.pdf` files (iterates all pages).
- Uses `mammoth.extractRawText()` for `.docx` files.
- Skips unsupported file types with a `console.warn` message.

### 2. Chunker (`src/ingestion/chunker.ts`)

Splits raw text into overlapping fixed-size chunks.

```typescript
interface Chunk {
  text: string;
  source: SourceReference;
}

interface SourceReference {
  filename: string;
  chunkIndex: number;
}

function chunkText(text: string, filename: string, maxTokens?: number, overlapTokens?: number): Chunk[]
```

- Default `maxTokens = 500`, `overlapTokens = 50`.
- Token approximation: 1 token ≈ 4 characters (standard heuristic for English text). This avoids a tokeniser dependency while staying within Cohere's limits.
- Overlap is implemented by back-stepping `overlapTokens * 4` characters at the end of each chunk before starting the next.

### 3. CohereEmbedder (`src/ingestion/cohereEmbedder.ts`)

Generates embeddings for an array of text strings using the Cohere SDK.

```typescript
function embedChunks(chunks: Chunk[], apiKey: string): Promise<EmbeddedChunk[]>

interface EmbeddedChunk {
  text: string;
  embedding: number[];
  source: SourceReference;
}
```

- Calls `cohere.embed({ model: 'embed-english-v3.0', inputType: 'search_document', texts: [...] })`.
- Batches requests if the chunk count exceeds Cohere's per-request limit (96 texts).

### 4. VectorStore (`src/shared/vectorStore.ts`)

Handles serialisation and deserialisation of the vector store file.

```typescript
interface VectorStore {
  version: string;
  createdAt: string;
  chunks: EmbeddedChunk[];
}

function saveVectorStore(store: VectorStore, filePath: string): Promise<void>
function loadVectorStore(filePath: string): Promise<VectorStore>
```

- Writes/reads a JSON file at the given path.
- `loadVectorStore` throws a typed `VectorStoreError` if the file is missing or JSON is malformed.

### 5. Retriever (`src/rag/retriever.ts`)

Performs semantic search against the vector store.

```typescript
function cosineSimilarity(a: number[], b: number[]): number
function retrieve(query: string, store: VectorStore, apiKey: string, topK?: number): Promise<ScoredChunk[]>

interface ScoredChunk extends EmbeddedChunk {
  score: number;
}
```

- Embeds the query with `inputType: 'search_query'`.
- Computes cosine similarity between query embedding and every stored chunk embedding.
- Returns top `topK` (default 20) chunks sorted by descending score.

### 6. Reranker (`src/rag/reranker.ts`)

Re-scores candidate chunks using Cohere's Rerank model.

```typescript
function rerank(query: string, candidates: ScoredChunk[], apiKey: string, topN?: number): Promise<ScoredChunk[]>
```

- Calls `cohere.rerank({ model: 'rerank-english-v3', query, documents: [...], topN: 5 })`.
- Returns top `topN` (default 5) chunks in reranked order.
- On API failure: logs the error, falls back to returning the top 5 from `candidates` (already sorted by cosine similarity).

### 7. Generator (`src/rag/generator.ts`)

Synthesises a response from reranked chunks using Cohere's Command model.

```typescript
interface GeneratorResponse {
  answer: string;
  sources: SourceReference[];
}

function generate(query: string, chunks: ScoredChunk[], apiKey: string): Promise<GeneratorResponse>
```

- Builds a system prompt instructing the model to answer only from the provided context.
- Formats chunks as numbered context blocks in the user message.
- Calls `cohere.chat({ model: 'command-r-plus', messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }] })`.
- Attaches `sources` from the input chunks' `SourceReference` fields.

### 8. RAGPipeline (`src/rag/ragPipeline.ts`)

Orchestrates the full query flow.

```typescript
interface RAGResult {
  answer: string;
  sources: SourceReference[];
}

function runQuery(query: string, store: VectorStore, apiKey: string): Promise<RAGResult>
```

### 9. Chat UI (`src/components/`)

React components:

| Component | Responsibility |
|---|---|
| `App.tsx` | Root component; loads vector store on mount; manages API key validation |
| `ChatWindow.tsx` | Scrollable conversation history |
| `MessageBubble.tsx` | Renders a single user or assistant message |
| `SourceList.tsx` | Renders source citations below an assistant message |
| `QueryInput.tsx` | Text input + submit button; disabled during processing |
| `LoadingIndicator.tsx` | Animated spinner shown while query is in-flight |
| `ErrorBanner.tsx` | Displays configuration or runtime errors |

---

## Data Models

### VectorStore JSON Schema

```json
{
  "version": "1.0",
  "createdAt": "2024-01-01T00:00:00.000Z",
  "chunks": [
    {
      "text": "...",
      "embedding": [0.123, -0.456, ...],
      "source": {
        "filename": "deftech_field_comms_manual.docx",
        "chunkIndex": 0
      }
    }
  ]
}
```

### Chat Message (in-memory, React state)

```typescript
interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceReference[];
  timestamp: Date;
}
```

### Environment Variables (`.env`)

```
VITE_COHERE_API_KEY=your-api-key-here
```

The `VITE_` prefix exposes the variable to the Vite browser bundle via `import.meta.env`.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Property-based testing is applicable here because the core RAG pipeline contains several pure functions (chunking, cosine similarity, ranking, serialisation) whose correctness must hold across a wide range of inputs. We use **fast-check** as the PBT library.

---

### Property 1: Chunk size invariant

*For any* text string and any chunking configuration, every produced chunk SHALL contain no more than `maxTokens * 4` characters (using the 4-chars-per-token approximation).

**Validates: Requirements 1.4**

---

### Property 2: Chunk overlap invariant

*For any* text string that produces two or more consecutive chunks, the suffix of chunk *n* and the prefix of chunk *n+1* SHALL share exactly `overlapTokens * 4` characters of overlap.

**Validates: Requirements 1.4**

---

### Property 3: Source reference completeness

*For any* text string and filename, every chunk produced by `chunkText` SHALL carry a `SourceReference` with the correct filename and a unique, sequential `chunkIndex` starting at 0.

**Validates: Requirements 1.5**

---

### Property 4: Vector store round-trip

*For any* array of `EmbeddedChunk` objects (with arbitrary text, embedding vectors, and source references), serialising to JSON and deserialising SHALL produce a structurally equal array.

**Validates: Requirements 2.2**

---

### Property 5: Cosine similarity bounds

*For any* two non-zero embedding vectors of equal dimension, `cosineSimilarity(a, b)` SHALL return a value in the closed interval [-1, 1].

**Validates: Requirements 3.2**

---

### Property 6: Cosine similarity symmetry

*For any* two non-zero embedding vectors, `cosineSimilarity(a, b)` SHALL equal `cosineSimilarity(b, a)`.

**Validates: Requirements 3.2**

---

### Property 7: Retrieval ranking correctness

*For any* vector store containing more than 20 chunks and any query embedding, the chunks returned by `retrieve` SHALL be the 20 chunks with the highest cosine similarity scores, in descending order.

**Validates: Requirements 3.3**

---

### Property 8: Reranker top-N selection

*For any* rerank API response containing N results (N ≥ 5), the reranker SHALL return exactly 5 chunks in the order provided by the rerank response.

**Validates: Requirements 4.2**

---

### Property 9: Generator source reference propagation

*For any* set of `ScoredChunk` objects passed to `generate`, the returned `GeneratorResponse.sources` SHALL contain a `SourceReference` for every input chunk.

**Validates: Requirements 5.4**

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| Vector store file missing at startup | `ErrorBanner` shown: "Vector store not found. Please run `npm run ingest` first." |
| Vector store JSON malformed | `ErrorBanner` shown: "Vector store is corrupted. Please re-run `npm run ingest`." |
| `VITE_COHERE_API_KEY` missing or empty | `ErrorBanner` shown: "Cohere API key not configured. Add it to your `.env` file." App does not proceed. |
| Cohere embed API failure (query time) | Error propagated to UI; `ErrorBanner` shown with message. |
| Cohere rerank API failure | Logged to console; fallback to top-5 cosine similarity results. |
| Cohere chat API failure | Error propagated to UI; `ErrorBanner` shown with message. |
| Unsupported file type in `Docs/` | `console.warn` during ingestion; file skipped; ingestion continues. |
| Empty `Docs/` folder | Ingestion script exits with a clear error message. |

---

## Testing Strategy

### Unit Tests (Vitest)

Focus on pure functions and component behaviour with concrete examples:

- `chunker.ts`: fixture texts with known chunk counts and overlap positions.
- `retriever.ts` (`cosineSimilarity`): known vector pairs with expected similarity values (e.g., identical vectors → 1, orthogonal → 0).
- `vectorStore.ts`: round-trip with a small fixture store.
- React components: React Testing Library tests for `QueryInput` (disabled state), `LoadingIndicator` (visibility), `SourceList` (renders citations), `ErrorBanner` (renders message).

### Property-Based Tests (Vitest + fast-check, minimum 100 iterations each)

Each test is tagged with the corresponding design property.

| Test | Property | fast-check Arbitraries |
|---|---|---|
| Chunk size invariant | Property 1 | `fc.string()`, `fc.integer({ min: 100, max: 1000 })` |
| Chunk overlap invariant | Property 2 | `fc.string({ minLength: 5000 })` |
| Source reference completeness | Property 3 | `fc.string()`, `fc.string()` (filename) |
| Vector store round-trip | Property 4 | `fc.array(fc.record({ text: fc.string(), embedding: fc.array(fc.float()), source: fc.record({ filename: fc.string(), chunkIndex: fc.nat() }) }))` |
| Cosine similarity bounds | Property 5 | `fc.array(fc.float({ noNaN: true }), { minLength: 1 })` (×2) |
| Cosine similarity symmetry | Property 6 | Same as Property 5 |
| Retrieval ranking correctness | Property 7 | `fc.array(embeddedChunkArb, { minLength: 21 })` |
| Reranker top-N selection | Property 8 | `fc.array(scoredChunkArb, { minLength: 5 })` |
| Generator source reference propagation | Property 9 | `fc.array(scoredChunkArb, { minLength: 1 })` |

**Tag format**: `// Feature: deftech-rag-assistant, Property N: <property text>`

### Integration Tests

- Ingestion script: run against a fixture `Docs/` folder with a known PDF and DOCX; verify `vector-store.json` is created with the expected structure.
- Cohere API calls: mock the Cohere SDK; verify `embed()`, `rerank()`, and `chat()` are called with the correct parameters.

### Manual / Smoke Tests

- Verify `.env` missing → error banner shown, app does not start.
- Verify `.gitignore` contains `.env` and `vector-store.json`.
- Verify `package.json` lists all required dependencies.
- Verify contrast ratios meet 4.5:1 using browser DevTools accessibility checker.
