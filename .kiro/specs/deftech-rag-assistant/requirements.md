# Requirements Document

## Introduction

The DefTech RAG Assistant is a locally-run AI-powered chat application that enables DefTech staff to interrogate defence manuals, procedures, and doctrine stored as PDF and DOCX files. The system uses Retrieval-Augmented Generation (RAG) to retrieve semantically relevant document chunks from a local vector store, rerank them for relevance, and synthesise accurate, traceable answers using Cohere's language models. The application is built entirely in TypeScript, with a React frontend that calls the Cohere API directly — no backend server is required. Accuracy and traceability are primary concerns: every response must cite the source document and chunk from which the answer was derived, and users must be able to inspect the raw source material for any citation.

## Glossary

- **RAG_System**: The end-to-end Retrieval-Augmented Generation application, including ingestion, retrieval, reranking, and generation components.
- **Chat_Interface**: The React-based web user interface through which staff submit queries and receive responses.
- **Document_Ingester**: The TypeScript component responsible for loading, parsing, chunking, and embedding PDF and DOCX source documents.
- **Vector_Store**: The local file-based store that persists document chunk embeddings for semantic search.
- **Retriever**: The component that performs semantic search against the Vector_Store to find candidate chunks relevant to a query.
- **Reranker**: The component that uses Cohere's Rerank model to re-score and reorder candidate chunks by relevance to the query.
- **Generator**: The component that uses Cohere's Command model to synthesise a response from the reranked chunks.
- **Chunk**: A fixed-size, overlapping segment of text extracted from a source document during ingestion.
- **Embedding**: A numerical vector representation of a Chunk or query, produced by Cohere's embedding model.
- **Source_Reference**: A citation that identifies the originating document filename, chunk index, and raw chunk text for a piece of retrieved content.
- **Config_File**: A local configuration file (not committed to version control) that stores the user's Cohere API key and tunable parameters.
- **Loading_Indicator**: A visual element displayed in the Chat_Interface while the RAG_System is processing a query.
- **Ingestion_Script**: A standalone TypeScript/Node.js script that pre-processes documents and writes the Vector_Store file to disk before the React app is launched.
- **Pipeline_Panel**: A collapsible sidebar that displays real-time progress of each RAG pipeline step for every query submitted in the session.
- **Query_Trace**: A record of the pipeline steps executed for a single query, grouped and displayed in the Pipeline_Panel.
- **Suggested_Questions**: A pre-defined list of relevant questions surfaced to the user when they focus the query input field.

---

## Requirements

### Requirement 1: Document Ingestion and Chunking

**User Story:** As a DefTech system administrator, I want the system to ingest PDF and DOCX files from the Docs folder, so that their content is available for semantic search.

#### Acceptance Criteria

1. WHEN the Ingestion_Script is executed and no Vector_Store exists, THE Document_Ingester SHALL parse all PDF and DOCX files located in the `Docs` folder.
2. WHEN parsing a PDF file, THE Document_Ingester SHALL extract all readable text content from every page.
3. WHEN parsing a DOCX file, THE Document_Ingester SHALL extract all readable text content from every paragraph and table cell.
4. THE Document_Ingester SHALL split extracted text into Chunks of no more than 500 tokens, with an overlap of 50 tokens between consecutive Chunks.
5. THE Document_Ingester SHALL associate each Chunk with a Source_Reference containing the originating filename and the chunk index within that file.
6. IF a file in the `Docs` folder is neither a PDF nor a DOCX, THEN THE Document_Ingester SHALL skip that file and log a warning message identifying the skipped filename.

---

### Requirement 2: Embedding and Vector Store Persistence

**User Story:** As a DefTech system administrator, I want document chunks to be embedded and stored locally, so that semantic search can be performed without re-processing documents on every startup.

#### Acceptance Criteria

1. THE Document_Ingester SHALL generate an Embedding for each Chunk using Cohere's `embed-english-v3.0` model via the Cohere TypeScript SDK.
2. THE Vector_Store SHALL persist all Chunk text, Embeddings, and Source_References to a local JSON file at `public/vector-store.json`.
3. WHEN the RAG_System is initialised and a valid Vector_Store file already exists, THE RAG_System SHALL load the Vector_Store from disk without re-ingesting or re-embedding documents.
4. IF the Vector_Store file is missing or corrupted, THEN THE RAG_System SHALL display an error message prompting the user to re-run the Ingestion_Script.
5. THE Vector_Store SHALL be stored as a local file within the project directory and SHALL NOT require a running database server.

---

### Requirement 3: Semantic Retrieval

**User Story:** As a DefTech staff member, I want the system to find the most relevant document sections for my query, so that responses are grounded in accurate source material.

#### Acceptance Criteria

1. WHEN a user submits a query, THE Retriever SHALL generate an Embedding for the query using Cohere's `embed-english-v3.0` model with `inputType: 'search_query'`.
2. THE Retriever SHALL compute cosine similarity between the query Embedding and all Chunk Embeddings in the Vector_Store.
3. THE Retriever SHALL return the top 20 Chunks ranked by cosine similarity score as candidate results.

---

### Requirement 4: Reranking

**User Story:** As a DefTech staff member, I want the most relevant chunks to be prioritised before answer generation, so that the response is based on the highest-quality evidence.

#### Acceptance Criteria

1. WHEN the Retriever returns candidate Chunks, THE Reranker SHALL submit the query and all candidate Chunks to Cohere's `rerank-english-v3.0` model via the Cohere TypeScript SDK.
2. THE Reranker SHALL return the top 5 Chunks as ranked by Cohere's Rerank model.
3. IF the Rerank API call fails, THEN THE Reranker SHALL fall back to using the top 5 Chunks from the Retriever's cosine similarity ranking and SHALL log an error message.

---

### Requirement 5: Response Generation

**User Story:** As a DefTech staff member, I want the system to produce a clear, accurate answer to my question, so that I can make informed planning decisions without reading entire documents.

#### Acceptance Criteria

1. WHEN the Reranker returns the top 5 Chunks, THE Generator SHALL submit the query and the Chunk texts to Cohere's `command-a-03-2025` model via `CohereClientV2` with a system prompt instructing it to answer only from the provided context.
2. THE Generator SHALL produce a response that directly addresses the user's query using only information present in the provided Chunks.
3. IF the provided Chunks do not contain sufficient information to answer the query, THEN THE Generator SHALL respond with a message stating that the information was not found in the available documents.
4. THE Generator SHALL include Source_References for each Chunk used in the response, with each Source_Reference carrying the source filename, chunk index, and the raw chunk text.

---

### Requirement 6: Chat Interface

**User Story:** As a DefTech staff member, I want a simple, modern chat interface built in React, so that I can ask questions in natural language and receive responses in a familiar conversational format.

#### Acceptance Criteria

1. THE Chat_Interface SHALL be implemented as a React application written in TypeScript.
2. THE Chat_Interface SHALL display a text input field where the user can type a query.
3. THE Chat_Interface SHALL display a submit button that the user can activate to send a query.
4. WHEN a query is submitted, THE Chat_Interface SHALL display the user's query in the conversation history.
5. WHEN a query is submitted, THE Chat_Interface SHALL display a Loading_Indicator inline in the chat (left-aligned, below the last message) until the RAG_System returns a response.
6. WHEN the RAG_System returns a response, THE Chat_Interface SHALL hide the Loading_Indicator and display the response in the conversation history.
7. THE Chat_Interface SHALL display Source_References alongside each response as an expandable accordion. Each accordion item SHALL show the source filename and chunk index in the header, and reveal the raw chunk text when expanded.
8. THE Chat_Interface SHALL maintain a scrollable conversation history showing all prior queries and responses within the current session.
9. WHILE a query is being processed, THE Chat_Interface SHALL disable the text input field and submit button to prevent duplicate submissions.
10. THE Chat_Interface SHALL apply rounded corners to all interactive elements and message bubbles.
11. THE Chat_Interface SHALL apply gradient colours to primary UI surfaces and the submit button.
12. THE Chat_Interface SHALL maintain a colour contrast ratio of at least 4.5:1 between text and background colours on all interactive and informational elements.
13. THE Chat_Interface SHALL apply a visually distinct hover effect to all interactive elements, including the submit button and Source_Reference accordion items.

---

### Requirement 7: Suggested Questions

**User Story:** As a DefTech staff member, I want to see relevant example questions when I click the input field, so that I can quickly understand what the system can answer and get started without having to think of a question from scratch.

#### Acceptance Criteria

1. WHEN the user focuses the query input field, THE Chat_Interface SHALL display a dropdown list of Suggested_Questions above the input.
2. THE Suggested_Questions SHALL be derived from the content of the ingested documents and cover key topics across both source documents.
3. WHEN the user types in the input field, THE Chat_Interface SHALL filter the Suggested_Questions list to show only questions matching the current input text.
4. WHEN the user selects a Suggested_Question, THE Chat_Interface SHALL submit that question immediately and close the dropdown.
5. THE dropdown SHALL close when the user clicks outside the input area or presses Escape.
6. THE Suggested_Questions dropdown SHALL NOT be shown while a query is being processed.

---

### Requirement 8: Pipeline Activity Panel

**User Story:** As a DefTech staff member, I want to see what the system is doing while it processes my question, so that I have confidence the system is working and understand how the RAG pipeline operates.

#### Acceptance Criteria

1. THE Chat_Interface SHALL include a collapsible Pipeline_Panel on the right side of the screen, occupying up to one quarter of the available screen width when open.
2. THE Pipeline_Panel SHALL display a Query_Trace for each question submitted in the current session, grouped by query with the first 7 words of the question shown as the group heading.
3. Each Query_Trace SHALL show three pipeline steps in order: Semantic Search, Reranking, and Generating Answer.
4. WHILE a pipeline step is in progress, THE Pipeline_Panel SHALL display an animated loading indicator next to that step.
5. WHEN a pipeline step completes successfully, THE Pipeline_Panel SHALL replace the loading indicator with a green checkmark badge and display a completion detail (e.g. "20 candidates found").
6. WHEN a pipeline step fails, THE Pipeline_Panel SHALL display a red error badge next to that step.
7. Each pipeline step SHALL display a descriptive icon and label identifying the operation being performed.
8. THE Pipeline_Panel SHALL be collapsible to a narrow icon strip and SHALL expand automatically when a new query is submitted.
9. Query_Traces SHALL be displayed in reverse chronological order (most recent at the top).
10. Each Query_Trace SHALL be individually collapsible within the panel.

---

### Requirement 9: Configuration

**User Story:** As a DefTech system administrator, I want to supply my Cohere API key via a configuration file, so that credentials are not hardcoded in the application source code.

#### Acceptance Criteria

1. THE RAG_System SHALL read the Cohere API key exclusively from the Config_File at startup.
2. THE Config_File SHALL be a file named `.env` located in the project root directory, with the key named `VITE_COHERE_API_KEY`.
3. IF the Config_File is absent or the Cohere API key field is empty, THEN THE RAG_System SHALL display an error message identifying the missing configuration and SHALL NOT proceed to load the vector store or accept queries.
4. THE RAG_System SHALL provide a `.env.example` file containing all required configuration keys with placeholder values, to guide administrators during setup.

---

### Requirement 10: Secret Protection

**User Story:** As a DefTech system administrator, I want the configuration file containing the API key to be excluded from version control, so that credentials are never accidentally committed to a repository.

#### Acceptance Criteria

1. THE RAG_System SHALL include a `.gitignore` file in the project root.
2. THE `.gitignore` file SHALL contain an entry that excludes the `.env` Config_File from being tracked by Git.
3. THE `.gitignore` file SHALL contain an entry that excludes the local Vector_Store file from being tracked by Git.

---

### Requirement 11: Local Execution

**User Story:** As a DefTech system administrator, I want the entire application to run on a local machine without external infrastructure, so that sensitive defence documents are never transmitted to third-party servers beyond the Cohere API calls.

#### Acceptance Criteria

1. THE RAG_System SHALL run entirely on the user's local machine using a standard Node.js environment with no backend server process required at runtime.
2. THE Vector_Store SHALL be stored as a local file and SHALL NOT require any cloud storage or remote database service.
3. THE Chat_Interface SHALL be served by a local Vite development server and SHALL be accessible via a browser at `localhost` without requiring an internet connection beyond Cohere API calls.
4. THE RAG_System SHALL include a `package.json` file listing all Node.js package dependencies required to run the application, installable via `npm install`.
