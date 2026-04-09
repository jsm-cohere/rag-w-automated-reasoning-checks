# Implementation Plan: DefTech RAG Assistant

## Overview

Implement the DefTech RAG Assistant in two phases: first the Node.js ingestion pipeline, then the Vite + React chat application. Each task builds incrementally on the previous, ending with full integration. All Cohere API calls use the Cohere TypeScript SDK directly — no backend server.

## Tasks

- [x] 1. Project scaffolding and configuration
  - Initialise a Vite + React + TypeScript project (`npm create vite@latest`)
  - Add dependencies: `cohere-ai`, `pdf-parse`, `mammoth`, `vitest`, `@vitest/ui`, `fast-check`, `@testing-library/react`, `@testing-library/jest-dom`, `@types/pdf-parse`, `@types/mammoth`
  - Create `.env.example` with `VITE_COHERE_API_KEY=your-api-key-here`
  - Create `.env` (local only) with the actual key
  - Create `.gitignore` with entries for `.env` and `vector-store.json`
  - Configure `vitest.config.ts` with jsdom environment and `@testing-library/jest-dom` setup
  - Create `tsconfig.json` / `tsconfig.node.json` to cover both `src/` and `scripts/`
  - _Requirements: 7.1, 7.2, 7.4, 8.1, 8.2, 8.3, 9.4_

- [x] 2. Shared types and interfaces
  - [x] 2.1 Create `src/shared/types.ts` with all shared interfaces
    - Define `SourceReference`, `Chunk`, `EmbeddedChunk`, `ScoredChunk`, `VectorStore`, `ChatMessage`, `RAGResult`, `GeneratorResponse`
    - Define `VectorStoreError` typed error class
    - _Requirements: 1.5, 2.2, 3.2, 5.4_

- [x] 3. Document parser
  - [x] 3.1 Implement `src/ingestion/documentParser.ts`
    - Use `pdf-parse` to extract text from `.pdf` files (all pages)
    - Use `mammoth.extractRawText()` to extract text from `.docx` files
    - Skip unsupported file types with `console.warn` identifying the filename
    - Return `ParsedDocument[]`
    - _Requirements: 1.1, 1.2, 1.3, 1.6_

  - [ ]* 3.2 Write unit tests for `documentParser.ts`
    - Test PDF parsing with a fixture PDF
    - Test DOCX parsing with a fixture DOCX
    - Test that unsupported files are skipped and a warning is logged
    - _Requirements: 1.2, 1.3, 1.6_

- [x] 4. Chunker
  - [x] 4.1 Implement `src/ingestion/chunker.ts`
    - Split text into chunks of `maxTokens * 4` characters (default 500 tokens → 2000 chars)
    - Apply overlap of `overlapTokens * 4` characters (default 50 tokens → 200 chars)
    - Attach `SourceReference` with `filename` and sequential `chunkIndex` starting at 0
    - _Requirements: 1.4, 1.5_

  - [ ]* 4.2 Write property test for chunk size invariant
    - **Property 1: Chunk size invariant**
    - **Validates: Requirements 1.4**
    - Use `fc.string()` and `fc.integer({ min: 100, max: 1000 })` for `maxTokens`
    - Assert every chunk's text length ≤ `maxTokens * 4`

  - [ ]* 4.3 Write property test for chunk overlap invariant
    - **Property 2: Chunk overlap invariant**
    - **Validates: Requirements 1.4**
    - Use `fc.string({ minLength: 5000 })` to guarantee multiple chunks
    - Assert suffix of chunk *n* and prefix of chunk *n+1* share exactly `overlapTokens * 4` characters

  - [ ]* 4.4 Write property test for source reference completeness
    - **Property 3: Source reference completeness**
    - **Validates: Requirements 1.5**
    - Use `fc.string()` for text and `fc.string()` for filename
    - Assert every chunk has the correct filename and a unique sequential `chunkIndex` starting at 0

  - [ ]* 4.5 Write unit tests for `chunker.ts`
    - Test with a fixture text of known length; assert expected chunk count and overlap positions
    - Test edge case: text shorter than one chunk produces exactly one chunk
    - _Requirements: 1.4, 1.5_

- [x] 5. Cohere embedder
  - [x] 5.1 Implement `src/ingestion/cohereEmbedder.ts`
    - Call `cohere.embed({ model: 'embed-english-v3.0', inputType: 'search_document', texts: [...] })`
    - Batch requests in groups of 96 (Cohere per-request limit)
    - Return `EmbeddedChunk[]`
    - _Requirements: 2.1_

  - [ ]* 5.2 Write unit tests for `cohereEmbedder.ts`
    - Mock the Cohere SDK; verify `embed()` is called with correct model, inputType, and batched texts
    - _Requirements: 2.1_

- [x] 6. Vector store persistence
  - [x] 6.1 Implement `src/shared/vectorStore.ts`
    - `saveVectorStore`: serialise `VectorStore` to JSON and write to disk
    - `loadVectorStore`: read and parse JSON; throw `VectorStoreError` if file missing or malformed
    - _Requirements: 2.2, 2.3, 2.4, 2.5_

  - [ ]* 6.2 Write property test for vector store round-trip
    - **Property 4: Vector store round-trip**
    - **Validates: Requirements 2.2**
    - Use `fc.array(fc.record({ text: fc.string(), embedding: fc.array(fc.float()), source: fc.record({ filename: fc.string(), chunkIndex: fc.nat() }) }))`
    - Assert serialise → deserialise produces a structurally equal `chunks` array

  - [ ]* 6.3 Write unit tests for `vectorStore.ts`
    - Test `loadVectorStore` throws `VectorStoreError` when file is missing
    - Test `loadVectorStore` throws `VectorStoreError` when JSON is malformed
    - _Requirements: 2.3, 2.4_

- [x] 7. Ingestion script
  - [x] 7.1 Implement `scripts/ingest.ts`
    - Read `VITE_COHERE_API_KEY` from `.env` (use `dotenv`); exit with error if missing
    - Call `parseDocuments`, `chunkText`, `embedChunks`, `saveVectorStore` in sequence
    - Exit with a clear error message if `Docs/` is empty
    - _Requirements: 1.1, 2.1, 2.2, 7.1, 7.3_

  - Add `"ingest": "ts-node scripts/ingest.ts"` (or `tsx`) script to `package.json`
  - _Requirements: 9.4_

  - [ ]* 7.2 Write integration tests for the ingestion script
    - Use a fixture `Docs/` folder with a known PDF and DOCX
    - Mock Cohere `embed()` to return deterministic vectors
    - Assert `vector-store.json` is created with the expected structure (version, createdAt, chunks array)
    - _Requirements: 1.1, 2.2_

- [x] 8. Checkpoint — ingestion pipeline complete
  - Ensure all ingestion tests pass, ask the user if questions arise.

- [x] 9. Retriever
  - [x] 9.1 Implement `src/rag/retriever.ts`
    - Implement `cosineSimilarity(a, b)`: dot product divided by product of magnitudes; return 0 for zero vectors
    - Implement `retrieve`: embed query with `inputType: 'search_query'`, compute cosine similarity against all stored chunks, return top `topK` (default 20) sorted descending
    - _Requirements: 3.1, 3.2, 3.3_

  - [ ]* 9.2 Write property test for cosine similarity bounds
    - **Property 5: Cosine similarity bounds**
    - **Validates: Requirements 3.2**
    - Use `fc.array(fc.float({ noNaN: true }), { minLength: 1 })` for both vectors (same length)
    - Assert result is in [-1, 1]

  - [ ]* 9.3 Write property test for cosine similarity symmetry
    - **Property 6: Cosine similarity symmetry**
    - **Validates: Requirements 3.2**
    - Same arbitraries as Property 5
    - Assert `cosineSimilarity(a, b) === cosineSimilarity(b, a)`

  - [ ]* 9.4 Write property test for retrieval ranking correctness
    - **Property 7: Retrieval ranking correctness**
    - **Validates: Requirements 3.3**
    - Use `fc.array(embeddedChunkArb, { minLength: 21 })` and a fixed query embedding
    - Assert returned chunks are the 20 highest-scoring, in descending order

  - [ ]* 9.5 Write unit tests for `retriever.ts`
    - Test `cosineSimilarity` with known vector pairs: identical vectors → 1, orthogonal → 0
    - Mock Cohere `embed()` for query embedding; verify correct `inputType: 'search_query'`
    - _Requirements: 3.1, 3.2, 3.3_

- [x] 10. Reranker
  - [x] 10.1 Implement `src/rag/reranker.ts`
    - Call `cohere.rerank({ model: 'rerank-english-v3', query, documents: [...], topN: 5 })`
    - Return top `topN` (default 5) chunks in reranked order
    - On API failure: log error, fall back to top 5 from input `candidates` (already sorted by cosine similarity)
    - _Requirements: 4.1, 4.2, 4.3_

  - [ ]* 10.2 Write property test for reranker top-N selection
    - **Property 8: Reranker top-N selection**
    - **Validates: Requirements 4.2**
    - Use `fc.array(scoredChunkArb, { minLength: 5 })` as mock rerank response
    - Assert exactly 5 chunks returned in the order provided by the rerank response

  - [ ]* 10.3 Write unit tests for `reranker.ts`
    - Mock Cohere `rerank()`; verify called with correct model and parameters
    - Test fallback: when `rerank()` throws, returns top 5 from cosine-sorted candidates
    - _Requirements: 4.1, 4.2, 4.3_

- [x] 11. Generator
  - [x] 11.1 Implement `src/rag/generator.ts`
    - Build system prompt instructing the model to answer only from provided context
    - Format chunks as numbered context blocks in the user message
    - Call `cohere.chat({ model: 'command-r-plus', messages: [...] })`
    - If chunks contain no relevant information, return the "not found" message
    - Attach `sources` from input chunks' `SourceReference` fields
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [ ]* 11.2 Write property test for generator source reference propagation
    - **Property 9: Generator source reference propagation**
    - **Validates: Requirements 5.4**
    - Use `fc.array(scoredChunkArb, { minLength: 1 })`
    - Mock `cohere.chat()` to return a fixed answer
    - Assert `GeneratorResponse.sources` contains a `SourceReference` for every input chunk

  - [ ]* 11.3 Write unit tests for `generator.ts`
    - Mock Cohere `chat()`; verify called with correct model and that system prompt is present
    - Test that sources array matches input chunk source references
    - _Requirements: 5.1, 5.4_

- [x] 12. RAG pipeline orchestration
  - [x] 12.1 Implement `src/rag/ragPipeline.ts`
    - Wire `retrieve` → `rerank` → `generate` in sequence
    - Accept `query`, `store`, and `apiKey`; return `RAGResult`
    - _Requirements: 3.1, 4.1, 5.1_

  - [ ]* 12.2 Write unit tests for `ragPipeline.ts`
    - Mock retriever, reranker, and generator; verify they are called in the correct order with correct arguments
    - _Requirements: 3.1, 4.1, 5.1_

- [x] 13. Checkpoint — RAG pipeline complete
  - Ensure all pipeline tests pass, ask the user if questions arise.

- [x] 14. React UI components
  - [x] 14.1 Implement `src/components/ErrorBanner.tsx`
    - Display a styled error message string
    - _Requirements: 6.1, 7.3, 2.4_

  - [x] 14.2 Implement `src/components/LoadingIndicator.tsx`
    - Animated spinner; shown while query is in-flight
    - _Requirements: 6.5_

  - [x] 14.3 Implement `src/components/SourceList.tsx`
    - Render a list of `SourceReference` items (filename + chunkIndex)
    - Apply hover effect to each citation
    - _Requirements: 6.7, 6.13_

  - [x] 14.4 Implement `src/components/MessageBubble.tsx`
    - Render a single `ChatMessage` (user or assistant role)
    - For assistant messages, render `SourceList` below the content
    - Apply rounded corners and appropriate background colour
    - _Requirements: 6.4, 6.6, 6.7, 6.10_

  - [x] 14.5 Implement `src/components/QueryInput.tsx`
    - Text input + submit button
    - Disable both while `isLoading` is true
    - Apply rounded corners, gradient to submit button, hover effect
    - _Requirements: 6.2, 6.3, 6.9, 6.10, 6.11, 6.12, 6.13_

  - [x] 14.6 Implement `src/components/ChatWindow.tsx`
    - Scrollable container rendering a list of `MessageBubble` components
    - Auto-scroll to bottom on new message
    - _Requirements: 6.8_

  - [ ]* 14.7 Write unit tests for UI components
    - `QueryInput`: assert input and button are disabled when `isLoading=true`
    - `LoadingIndicator`: assert it renders when visible
    - `SourceList`: assert it renders the correct number of citation items
    - `ErrorBanner`: assert it renders the provided message string
    - _Requirements: 6.2, 6.3, 6.5, 6.7, 6.9_

- [x] 15. App root and vector store integration
  - [x] 15.1 Implement `src/App.tsx`
    - On mount: validate `VITE_COHERE_API_KEY`; show `ErrorBanner` and halt if missing
    - On mount: call `loadVectorStore`; show `ErrorBanner` with appropriate message if missing or corrupted
    - Manage `ChatMessage[]` state; pass `runQuery` to `ChatWindow` / `QueryInput`
    - Show `LoadingIndicator` while query is in-flight; disable `QueryInput`
    - _Requirements: 2.3, 2.4, 6.1, 6.5, 6.6, 6.9, 7.1, 7.3, 9.1, 9.3_

  - [ ]* 15.2 Write unit tests for `App.tsx`
    - Mock `loadVectorStore` to throw `VectorStoreError`; assert `ErrorBanner` is rendered
    - Mock missing `VITE_COHERE_API_KEY`; assert `ErrorBanner` is rendered and query input is not shown
    - _Requirements: 2.4, 7.3_

- [x] 16. Final checkpoint — full integration
  - Ensure all tests pass (unit, property-based, integration), ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation at key milestones
- Property tests validate universal correctness properties (Properties 1–9 from the design)
- Unit tests validate specific examples and edge cases
- The ingestion script (`npm run ingest`) must be run once before launching the React app
