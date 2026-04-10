# Implementation Plan: French Language Support

## Overview

Add bilingual (English / French) support to the DefTech RAG Assistant. The implementation proceeds in layers: shared types → i18n infrastructure → UI components → RAG pipeline updates → ingestion script → property-based tests → steering docs.

## Tasks

- [x] 1. Add `Language` type to shared types
  - Export `Language = 'en' | 'fr'` from `src/shared/types.ts`
  - _Requirements: 4.1, 4.2, 6.1_

- [x] 2. Create translation infrastructure
  - [x] 2.1 Create `src/i18n/translations.ts`
    - Define `Translations` interface with all user-visible string keys: `appTitle`, `queryPlaceholder`, `sendButton`, `searchingDocuments`, `pipelineActivity`, `semanticSearch`, `reranking`, `generatingAnswer`, `suggestedQuestions`, `askToGetStarted`, `storeNotFound`, `storeCorrupted`, `storeLoadFailed`, `missingApiKey`, `loadingStore`, `frStoreNotFound`
    - Populate `en` and `fr` maps for every key
    - Re-export `Language` type from `src/shared/types.ts`
    - _Requirements: 2.1, 2.2, 2.3_

  - [ ]* 2.2 Write property test for translation lookup (Property 1)
    - **Property 1: Translation lookup never returns undefined**
    - Generate arbitrary `keyof Translations` values; assert `t(key)` returns a non-empty string for both `'en'` and `'fr'`
    - Tag: `// Feature: french-language-support, Property 1: Translation lookup never returns undefined`
    - **Validates: Requirements 2.5**

  - [x] 2.3 Create `src/i18n/LanguageContext.tsx`
    - Define `LanguageContextValue` interface with `language`, `setLanguage`, and `t`
    - Implement `LanguageProvider` component that wraps children and provides context
    - Implement `useLanguage()` hook
    - `t(key)` falls back to English string when key is missing in active language
    - _Requirements: 2.1, 2.4, 2.5_

- [x] 3. Create `LanguageToggle` component
  - Create `src/components/LanguageToggle.tsx`
  - Render two buttons: `EN` and `FR`
  - Read `language` and `setLanguage` from `useLanguage()`
  - Visually highlight the active option
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [x] 4. Update `cohereEmbedder.ts` to accept a configurable model
  - Add optional `model` parameter to `embedChunks` defaulting to `'embed-english-v3.0'`
  - Forward `model` to every `cohere.embed(…)` batch call
  - _Requirements: 6.1, 6.2, 6.3_

  - [ ]* 4.1 Write property test for embedder model forwarding (Property 4)
    - **Property 4: Embedder model forwarding**
    - Generate arbitrary non-empty chunk arrays and model strings; assert every mocked `cohere.embed` call receives the exact model string passed to `embedChunks`
    - Tag: `// Feature: french-language-support, Property 4: Embedder model forwarding`
    - **Validates: Requirements 6.1, 6.3**

- [x] 5. Update `retriever.ts` to accept a `language` parameter
  - Add `language: Language = 'en'` parameter before `topK` in `retrieve`
  - Add model-selection logic: `embed-multilingual-v3.0` when `language === 'fr'`, `embed-english-v3.0` otherwise
  - Add the required justification comment above the model-selection line explaining why `embed-multilingual-v3.0` is required for French to align query embeddings with the FrenchVectorStore
  - _Requirements: 4.1, 4.2, 4.4_

  - [ ]* 5.1 Write property test for retriever model selection (Property 5)
    - **Property 5: Retriever model selection matches language**
    - Generate arbitrary query strings and `Language` values; assert the model passed to `cohere.embed` inside `retrieve` matches `embed-english-v3.0` for `'en'` and `embed-multilingual-v3.0` for `'fr'`
    - Tag: `// Feature: french-language-support, Property 5: Retriever model selection matches language`
    - **Validates: Requirements 4.1, 4.2**

- [x] 6. Update `ragPipeline.ts` to thread `language` through to the retriever
  - Add `language: Language = 'en'` parameter to `runQuery` before `onStep`
  - Pass `language` to `retrieve(query, store, apiKey, language)`
  - _Requirements: 4.3_

- [x] 7. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Update `App.tsx` for bilingual support
  - [x] 8.1 Add language state and store-switching logic
    - Add `const [language, setLanguage] = useState<Language>('en')` state
    - Replace the single `useEffect` store loader with one keyed on `language` that loads `/vector-store-fr.json` when `language === 'fr'` and `/vector-store.json` otherwise
    - Handle `VectorStoreError` for the French store with `t('frStoreNotFound')` message
    - Pass `language` to `runQuery` in `handleQuery`
    - _Requirements: 1.5, 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 8.2 Wrap component tree in `LanguageProvider` and render `LanguageToggle`
    - Import and wrap the entire return value in `<LanguageProvider>`
    - Render `<LanguageToggle />` in the header alongside the app title
    - Replace all hardcoded UI strings in `App.tsx` with `t(key)` calls
    - _Requirements: 1.1, 2.1, 2.2, 2.3, 2.4_

  - [x] 8.3 Localise child components via `useLanguage`
    - Update `QueryInput`, `PipelinePanel`, `LoadingIndicator`, and `ErrorBanner` to consume `useLanguage()` and replace hardcoded strings with `t(key)` calls
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [ ]* 8.4 Write property test for document partitioning (Property 3)
    - **Property 3: Document partitioning is exhaustive and disjoint**
    - Generate arbitrary arrays of filename strings; assert the `fr_`-prefix partition produces two groups whose union equals the original collection and whose intersection is empty
    - Tag: `// Feature: french-language-support, Property 3: Document partitioning is exhaustive and disjoint`
    - **Validates: Requirements 5.1**

- [x] 9. Update `scripts/ingest.ts` for bilingual ingestion
  - Partition parsed docs into `enDocs` (no `fr_` prefix) and `frDocs` (`fr_` prefix)
  - Embed `enDocs` with `embed-english-v3.0` and write to `public/vector-store.json`; warn and skip if `enDocs` is empty
  - Embed `frDocs` with `embed-multilingual-v3.0` and write to `public/vector-store-fr.json`; warn and skip if `frDocs` is empty
  - Log chunk counts for each output file on completion
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.4_

- [x] 10. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Update steering documentation
  - Update or create a steering file (e.g., `.kiro/steering/bilingual-architecture.md`) documenting the two-vector-store architecture, the `fr_` filename convention, the model-per-language mapping, and the `Language` type usage
  - _Requirements: 4.4_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests use `vitest` + `fast-check` and run a minimum of 100 iterations
- Property 2 (language toggle idempotency) is a UI state property best covered by a React component unit test rather than PBT, and is addressed in task 8.2
- The English path is entirely unchanged in behaviour; all changes are additive
