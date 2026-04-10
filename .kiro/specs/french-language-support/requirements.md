# Requirements Document

## Introduction

This feature adds French language support to the DefTech RAG Assistant. Users can toggle between English and French via a UI control. When French is active, all interface text renders in French and queries are routed to a dedicated French vector store embedded with Cohere's multilingual model (`embed-multilingual-v3.0`). The English vector store and embedding pipeline remain unchanged. The ingestion script is extended to detect `fr_`-prefixed documents and produce a separate `public/vector-store-fr.json` output.

## Glossary

- **App**: The DefTech RAG Assistant React application (`src/App.tsx`).
- **LanguageToggle**: The UI control that switches the active language between English (`en`) and French (`fr`).
- **ActiveLanguage**: The currently selected language, either `en` or `fr`.
- **I18nProvider**: The component or context that supplies translated strings to all UI components based on `ActiveLanguage`.
- **EnglishVectorStore**: The vector store at `public/vector-store.json`, embedded with `embed-english-v3.0`.
- **FrenchVectorStore**: The vector store at `public/vector-store-fr.json`, embedded with `embed-multilingual-v3.0`.
- **RAGPipeline**: The orchestration module (`src/rag/ragPipeline.ts`) that sequences retrieve → rerank → generate.
- **Retriever**: The module (`src/rag/retriever.ts`) that embeds a query and scores chunks by cosine similarity.
- **Embedder**: The module (`src/ingestion/cohereEmbedder.ts`) that calls the Cohere embed endpoint.
- **IngestionScript**: The script (`scripts/ingest.ts`) that parses, chunks, embeds, and saves vector stores.
- **FrenchDocument**: Any source document whose filename begins with `fr_`.
- **EnglishDocument**: Any source document whose filename does not begin with `fr_`.

---

## Requirements

### Requirement 1: Language Toggle Control

**User Story:** As a user, I want a language toggle in the application header, so that I can switch the interface between English and French at any time.

#### Acceptance Criteria

1. THE App SHALL render a `LanguageToggle` control in the application header.
2. THE `LanguageToggle` SHALL display two selectable options: English (`EN`) and French (`FR`).
3. WHEN the user selects a language option, THE App SHALL update `ActiveLanguage` to the selected value.
4. THE `LanguageToggle` SHALL visually indicate which language is currently active.
5. THE App SHALL default `ActiveLanguage` to `en` on initial load.

---

### Requirement 2: Full UI Internationalisation

**User Story:** As a user, I want all visible text in the application to appear in my selected language, so that I can use the assistant entirely in French or English.

#### Acceptance Criteria

1. THE `I18nProvider` SHALL supply translated strings for every user-visible text element in the App, including but not limited to: the application title, placeholder text in `QueryInput`, labels in `PipelinePanel`, status messages in `LoadingIndicator`, and error messages in `ErrorBanner`.
2. WHEN `ActiveLanguage` is `fr`, THE `I18nProvider` SHALL supply French translations for all user-visible strings.
3. WHEN `ActiveLanguage` is `en`, THE `I18nProvider` SHALL supply English strings for all user-visible strings.
4. WHEN `ActiveLanguage` changes, THE App SHALL re-render all components with the updated translations without requiring a page reload.
5. IF a translation key is missing for the active language, THEN THE `I18nProvider` SHALL fall back to the English string for that key.

---

### Requirement 3: Language-Aware Vector Store Loading

**User Story:** As a user, I want my queries to search the correct document set for my selected language, so that I receive answers sourced from French documents when using French mode.

#### Acceptance Criteria

1. WHEN `ActiveLanguage` is `en`, THE App SHALL load and use the `EnglishVectorStore` (`/vector-store.json`) for all queries.
2. WHEN `ActiveLanguage` is `fr`, THE App SHALL load and use the `FrenchVectorStore` (`/vector-store-fr.json`) for all queries.
3. WHEN `ActiveLanguage` changes, THE App SHALL load the vector store corresponding to the new language before accepting the next query.
4. WHILE a vector store is loading after a language change, THE App SHALL display a loading indicator and prevent query submission.
5. IF the `FrenchVectorStore` file is not found, THEN THE App SHALL display an error message instructing the user to run `npm run ingest` to generate it.

---

### Requirement 4: Language-Aware Query Embedding

**User Story:** As a developer, I want the Retriever to use the correct Cohere embedding model for the active language, so that query embeddings are in the same semantic space as the stored document embeddings.

#### Acceptance Criteria

1. WHEN `ActiveLanguage` is `en`, THE `Retriever` SHALL embed queries using the `embed-english-v3.0` model with `inputType: 'search_query'`.
2. WHEN `ActiveLanguage` is `fr`, THE `Retriever` SHALL embed queries using the `embed-multilingual-v3.0` model with `inputType: 'search_query'`.
3. THE `RAGPipeline` SHALL pass `ActiveLanguage` to the `Retriever` on every query invocation.
4. THE `Retriever` source file SHALL contain a comment above the French model selection explaining that `embed-multilingual-v3.0` is required to align French query embeddings with the `FrenchVectorStore`, which was indexed using the same multilingual model.

---

### Requirement 5: French Document Ingestion

**User Story:** As a developer, I want the ingestion script to produce a separate French vector store, so that French documents are embedded with the multilingual model and stored independently from English content.

#### Acceptance Criteria

1. THE `IngestionScript` SHALL separate source documents into two groups: `FrenchDocument`s (filename starts with `fr_`) and `EnglishDocument`s (all others).
2. THE `IngestionScript` SHALL embed `EnglishDocument` chunks using the `embed-english-v3.0` model and write the result to `public/vector-store.json`.
3. THE `IngestionScript` SHALL embed `FrenchDocument` chunks using the `embed-multilingual-v3.0` model and write the result to `public/vector-store-fr.json`.
4. WHEN no `FrenchDocument`s are found in the `Docs/` directory, THE `IngestionScript` SHALL log a warning and skip French vector store generation without exiting with an error.
5. WHEN no `EnglishDocument`s are found in the `Docs/` directory, THE `IngestionScript` SHALL log a warning and skip English vector store generation without exiting with an error.
6. THE `IngestionScript` SHALL log the count of chunks written to each output file upon completion.

---

### Requirement 6: Multilingual Embedder Support

**User Story:** As a developer, I want the Embedder to accept a configurable model parameter, so that the same embedding function can be used for both English and French ingestion without duplication.

#### Acceptance Criteria

1. THE `Embedder` SHALL accept a `model` parameter that specifies which Cohere embedding model to use.
2. WHEN no `model` parameter is provided, THE `Embedder` SHALL default to `embed-english-v3.0`.
3. THE `Embedder` SHALL pass the provided `model` value to the Cohere embed API on every batch request.
4. THE `IngestionScript` SHALL call the `Embedder` with `embed-multilingual-v3.0` when processing `FrenchDocument` chunks.
