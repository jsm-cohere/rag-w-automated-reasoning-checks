# Requirements Document

## Introduction

The DefTech RAG Assistant is a locally-run AI-powered chat application that enables DefTech staff to interrogate defence manuals, procedures, and doctrine stored as PDF and DOCX files. The system uses Retrieval-Augmented Generation (RAG) to retrieve semantically relevant document chunks from a local vector store, rerank them for relevance, and synthesise accurate, traceable answers using Cohere's language models. The application is built entirely in TypeScript, with a React frontend that calls the Cohere API directly — no backend server is required. Accuracy and traceability are primary concerns: every response must cite the source document and chunk from which the answer was derived.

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
- **Source_Reference**: A citation that identifies the originating document filename and chunk position for a piece of retrieved content.
- **Config_File**: A local configuration file (not committed to version control) that stores the user's Cohere API key and tunable parameters.
- **Loading_Indicator**: A visual element displayed in the Chat_Interface while the RAG_System is processing a query.
- **Ingestion_Script**: A standalone TypeScript/Node.js script that pre-processes documents and writes the Vector_Store file to disk before the React app is launched.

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

1. THE Document_Ingester SHALL generate an Embedding for each Chunk using Cohere's embedding model via the Cohere TypeScript SDK.
2. THE Vector_Store SHALL persist all Chunk text, Embeddings, and Source_References to a local JSON file on disk.
3. WHEN the RAG_System is initialised and a valid Vector_Store file already exists, THE RAG_System SHALL load the Vector_Store from disk without re-ingesting or re-embedding documents.
4. IF the Vector_Store file is missing or corrupted, THEN THE RAG_System SHALL prompt the user to re-run the Ingestion_Script.
5. THE Vector_Store SHALL be stored as a local file within the project directory and SHALL NOT require a running database server.

---

### Requirement 3: Semantic Retrieval

**User Story:** As a DefTech staff member, I want the system to find the most relevant document sections for my query, so that responses are grounded in accurate source material.

#### Acceptance Criteria

1. WHEN a user submits a query, THE Retriever SHALL generate an Embedding for the query using Cohere's embedding model via the Cohere TypeScript SDK.
2. THE Retriever SHALL compute cosine similarity between the query Embedding and all Chunk Embeddings in the Vector_Store.
3. THE Retriever SHALL return the top 20 Chunks ranked by cosine similarity score as candidate results.

---

### Requirement 4: Reranking

**User Story:** As a DefTech staff member, I want the most relevant chunks to be prioritised before answer generation, so that the response is based on the highest-quality evidence.

#### Acceptance Criteria

1. WHEN the Retriever returns candidate Chunks, THE Reranker SHALL submit the query and all candidate Chunks to Cohere's Rerank model via the Cohere TypeScript SDK.
2. THE Reranker SHALL return the top 5 Chunks as ranked by Cohere's Rerank model.
3. IF the Rerank API call fails, THEN THE Reranker SHALL fall back to using the top 5 Chunks from the Retriever's cosine similarity ranking and SHALL log an error message.

---

### Requirement 5: Response Generation

**User Story:** As a DefTech staff member, I want the system to produce a clear, accurate answer to my question, so that I can make informed planning decisions without reading entire documents.

#### Acceptance Criteria

1. WHEN the Reranker returns the top 5 Chunks, THE Generator SHALL submit the query and the Chunk texts to Cohere's Command model via the Cohere TypeScript SDK with an instruction to answer based only on the provided context.
2. THE Generator SHALL produce a response that directly addresses the user's query using only information present in the provided Chunks.
3. IF the provided Chunks do not contain sufficient information to answer the query, THEN THE Generator SHALL respond with a message stating that the information was not found in the available documents.
4. THE Generator SHALL include Source_References for each Chunk used in the response, identifying the source filename and chunk index.

---

### Requirement 6: Chat Interface

**User Story:** As a DefTech staff member, I want a simple, modern chat interface built in React, so that I can ask questions in natural language and receive responses in a familiar conversational format.

#### Acceptance Criteria

1. THE Chat_Interface SHALL be implemented as a React application written in TypeScript.
2. THE Chat_Interface SHALL display a text input field where the user can type a query.
3. THE Chat_Interface SHALL display a submit button that the user can activate to send a query.
4. WHEN a query is submitted, THE Chat_Interface SHALL display the user's query in the conversation history.
5. WHEN a query is submitted, THE Chat_Interface SHALL display a Loading_Indicator until the RAG_System returns a response.
6. WHEN the RAG_System returns a response, THE Chat_Interface SHALL hide the Loading_Indicator and display the response in the conversation history.
7. THE Chat_Interface SHALL display Source_References alongside each response, identifying the source document filename and chunk index for each cited Chunk.
8. THE Chat_Interface SHALL maintain a scrollable conversation history showing all prior queries and responses within the current session.
9. WHILE a query is being processed, THE Chat_Interface SHALL disable the text input field and submit button to prevent duplicate submissions.
10. THE Chat_Interface SHALL apply rounded corners to all interactive elements and message bubbles.
11. THE Chat_Interface SHALL apply gradient colours to primary UI surfaces and the submit button.
12. THE Chat_Interface SHALL maintain a colour contrast ratio of at least 4.5:1 between text and background colours on all interactive and informational elements.
13. THE Chat_Interface SHALL apply a visually distinct hover effect to all interactive elements, including the submit button and any clickable Source_References.

---

### Requirement 7: Configuration

**User Story:** As a DefTech system administrator, I want to supply my Cohere API key via a configuration file, so that credentials are not hardcoded in the application source code.

#### Acceptance Criteria

1. THE RAG_System SHALL read the Cohere API key exclusively from the Config_File at startup.
2. THE Config_File SHALL be a file named `.env` located in the project root directory.
3. IF the Config_File is absent or the Cohere API key field is empty, THEN THE RAG_System SHALL display an error message identifying the missing configuration and SHALL NOT start.
4. THE RAG_System SHALL provide a `.env.example` file containing all required configuration keys with placeholder values, to guide administrators during setup.

---

### Requirement 8: Secret Protection

**User Story:** As a DefTech system administrator, I want the configuration file containing the API key to be excluded from version control, so that credentials are never accidentally committed to a repository.

#### Acceptance Criteria

1. THE RAG_System SHALL include a `.gitignore` file in the project root.
2. THE `.gitignore` file SHALL contain an entry that excludes the `.env` Config_File from being tracked by Git.
3. THE `.gitignore` file SHALL contain an entry that excludes the local Vector_Store file from being tracked by Git.

---

### Requirement 9: Local Execution

**User Story:** As a DefTech system administrator, I want the entire application to run on a local machine without external infrastructure, so that sensitive defence documents are never transmitted to third-party servers beyond the Cohere API calls.

#### Acceptance Criteria

1. THE RAG_System SHALL run entirely on the user's local machine using a standard Node.js environment with no backend server process required at runtime.
2. THE Vector_Store SHALL be stored as a local file and SHALL NOT require any cloud storage or remote database service.
3. THE Chat_Interface SHALL be served by a local Vite development server and SHALL be accessible via a browser at `localhost` without requiring an internet connection beyond Cohere API calls.
4. THE RAG_System SHALL include a `package.json` file listing all Node.js package dependencies required to run the application, installable via `npm install`.
