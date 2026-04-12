# Requirements Document

## Introduction

The Confidence Indicator feature adds a post-generation verification step to the DefTech RAG Assistant. After the generator produces a response, a separate Cohere API call evaluates the response against the retrieved source chunks to detect factual errors and inaccuracies. Additionally, the rerank relevance scores from the existing rerank step are used as a grounding quality signal — if the average relevance score across the top-N reranked chunks falls below a configurable threshold, the grounding is considered weak and the final confidence level is downgraded accordingly. The result is displayed as a color-coded icon (green, orange, red) in the top-right corner of each assistant message bubble. Users can hover for a summary (including grounding quality) and click for a detailed modal breakdown showing per-chunk rerank scores. This feature runs entirely in the browser, consistent with the existing client-side architecture.

## Glossary

- **Confidence_Verifier**: The module that sends the generated response and retrieved chunks to a Cohere model, parses the structured verification result, and combines it with the Grounding_Quality to produce a final Confidence_Level.
- **Verification_Result**: The structured output from the Confidence_Verifier containing categorized lists of errors and inaccuracies with explanations, plus the Grounding_Score and per-chunk rerank scores.
- **Error**: An egregious or factually incorrect statement in the generated response that directly contradicts the source chunks.
- **Inaccuracy**: A minor misrepresentation, imprecise claim, or unsupported detail in the generated response that does not rise to the level of an Error.
- **Confidence_Level**: A three-tier classification (green, orange, red) derived from the counts of Errors and Inaccuracies in a Verification_Result, subject to downgrade by weak Grounding_Quality.
- **Grounding_Quality**: A categorical assessment (strong, moderate, weak) of how relevant the retrieved source chunks are to the query, derived from the Grounding_Score.
- **Grounding_Score**: The arithmetic mean of the rerank relevance scores across all top-N reranked ScoredChunks returned by the Rerank_Model.
- **Grounding_Threshold**: A configurable numeric threshold (default 0.3) below which the Grounding_Score is classified as weak Grounding_Quality. A Grounding_Score at or above 0.3 but below 0.7 is moderate. A Grounding_Score at or above 0.7 is strong.
- **Confidence_Icon**: The colored SVG icon rendered in the top-right corner of an assistant message bubble representing the Confidence_Level.
- **Detail_Modal**: A dialog overlay that displays the full list of Errors and Inaccuracies with explanations, plus the Grounding_Score and per-chunk rerank scores, when the user clicks a Confidence_Icon.
- **Hover_Tooltip**: A small overlay that appears on pointer hover over a Confidence_Icon showing summary counts of Errors and Inaccuracies and the Grounding_Quality label.
- **Message_Bubble**: The existing `MessageBubble` component that renders a single chat message.
- **RAG_Pipeline**: The existing `runQuery` function that orchestrates embed → rerank → generate steps.
- **Command_Model**: The Cohere `command-a-03-2025` generative model used via `CohereClientV2`.
- **Rerank_Model**: The Cohere `rerank-english-v3.0` cross-encoder model used via `CohereClient`.
- **ScoredChunk**: The existing `ScoredChunk` type that includes a `score` field representing the rerank relevance score assigned by the Rerank_Model.

## Requirements

### Requirement 1: Verify Generated Responses

**User Story:** As a user, I want each assistant response to be automatically verified against the source chunks, so that I can trust the accuracy of the information provided.

#### Acceptance Criteria

1. WHEN the RAG_Pipeline produces a generated response, THE Confidence_Verifier SHALL send the response text and the retrieved source chunk texts to the Command_Model for verification.
2. THE Confidence_Verifier SHALL instruct the Command_Model to return a structured JSON object containing an array of Errors and an array of Inaccuracies, each with a quote from the response and an explanation.
3. WHEN the Command_Model returns a valid JSON response, THE Confidence_Verifier SHALL parse the response into a Verification_Result.
4. IF the Command_Model returns an unparseable or malformed response, THEN THE Confidence_Verifier SHALL treat the result as a failed verification and default to a Verification_Result with zero Errors and zero Inaccuracies.
5. IF the Command_Model API call fails due to a network or service error, THEN THE Confidence_Verifier SHALL log the error to the console and default to a Verification_Result with zero Errors and zero Inaccuracies.
6. WHEN the RAG_Pipeline provides the reranked ScoredChunks, THE Confidence_Verifier SHALL capture the rerank relevance score from each ScoredChunk.
7. THE Confidence_Verifier SHALL compute the Grounding_Score as the arithmetic mean of all captured rerank relevance scores.
8. THE Confidence_Verifier SHALL include the Grounding_Score and the individual per-chunk rerank scores in the Verification_Result.

### Requirement 2: Classify Confidence Level

**User Story:** As a user, I want the verification result to be classified into a clear confidence level that accounts for both factual accuracy and source relevance, so that I can quickly gauge the reliability of a response at a glance.

#### Acceptance Criteria

1. WHEN a Verification_Result contains 1 or more Errors, THE Confidence_Verifier SHALL classify the Confidence_Level as red regardless of the Inaccuracy count or Grounding_Quality.
2. WHEN a Verification_Result contains zero Errors and 3 or more Inaccuracies, THE Confidence_Verifier SHALL classify the Confidence_Level as orange regardless of Grounding_Quality.
3. WHEN a Verification_Result contains zero Errors and fewer than 3 Inaccuracies and the Grounding_Quality is strong or moderate, THE Confidence_Verifier SHALL classify the Confidence_Level as green.
4. WHEN a Verification_Result contains zero Errors and fewer than 3 Inaccuracies and the Grounding_Quality is weak, THE Confidence_Verifier SHALL downgrade the Confidence_Level from green to orange.
5. THE Confidence_Verifier SHALL classify Grounding_Quality as strong when the Grounding_Score is at or above 0.7.
6. THE Confidence_Verifier SHALL classify Grounding_Quality as moderate when the Grounding_Score is at or above 0.3 and below 0.7.
7. THE Confidence_Verifier SHALL classify Grounding_Quality as weak when the Grounding_Score is below 0.3.
8. FOR ALL Verification_Results, THE Confidence_Verifier SHALL produce exactly one Confidence_Level from the set {green, orange, red}.
9. FOR ALL Verification_Results, parsing the Verification_Result into a Confidence_Level and then re-parsing the same Verification_Result SHALL produce the same Confidence_Level (idempotence).

### Requirement 3: Display Confidence Icon

**User Story:** As a user, I want to see a color-coded icon on each assistant response, so that I can immediately identify the confidence level without reading details.

#### Acceptance Criteria

1. WHEN an assistant message has a Verification_Result, THE Message_Bubble SHALL render a Confidence_Icon in the top-right corner of the bubble.
2. THE Confidence_Icon SHALL display as a green circle icon when the Confidence_Level is green.
3. THE Confidence_Icon SHALL display as an orange triangle icon when the Confidence_Level is orange.
4. THE Confidence_Icon SHALL display as a red octagon icon when the Confidence_Level is red.
5. WHILE the Verification_Result is still loading, THE Message_Bubble SHALL render a neutral gray pulsing indicator in the Confidence_Icon position.
6. THE Confidence_Icon SHALL use colors that meet a minimum 4.5:1 contrast ratio against the `theme.surface` background.
7. THE Confidence_Icon SHALL use inline styles sourced from the shared `theme` object, consistent with the existing design system.

### Requirement 4: Show Hover Tooltip

**User Story:** As a user, I want to hover over the confidence icon to see a quick summary of the verification counts and source grounding quality, so that I can get more detail without leaving the conversation flow.

#### Acceptance Criteria

1. WHEN the user hovers the pointer over a green Confidence_Icon, THE Hover_Tooltip SHALL display the text indicating the number of Inaccuracies found, no Errors, and the Grounding_Quality label (strong, moderate, or weak).
2. WHEN the user hovers the pointer over an orange Confidence_Icon, THE Hover_Tooltip SHALL display the count of Inaccuracies found and the Grounding_Quality label.
3. WHEN the user hovers the pointer over a red Confidence_Icon, THE Hover_Tooltip SHALL display the count of Errors, the count of Inaccuracies found, and the Grounding_Quality label.
4. THE Hover_Tooltip SHALL display a line reading "Source grounding: " followed by the Grounding_Quality label (strong, moderate, or weak).
5. THE Hover_Tooltip SHALL appear within 200 milliseconds of the pointer entering the Confidence_Icon area.
6. THE Hover_Tooltip SHALL use rounded corners, the `theme.surface` background, and `theme.textPrimary` text color.
7. THE Hover_Tooltip SHALL have an `aria-label` attribute containing the same summary text for screen reader accessibility.

### Requirement 5: Show Detail Modal

**User Story:** As a user, I want to click the confidence icon to see a detailed breakdown of errors, inaccuracies, and source grounding scores, so that I can understand exactly what issues were found and how well the sources matched my query.

#### Acceptance Criteria

1. WHEN the user clicks an orange or red Confidence_Icon, THE Detail_Modal SHALL open as an overlay centered on the viewport.
2. THE Detail_Modal SHALL list each Error with its quoted text from the response and the explanation from the Verification_Result.
3. THE Detail_Modal SHALL list each Inaccuracy with its quoted text from the response and the explanation from the Verification_Result.
4. THE Detail_Modal SHALL visually distinguish Errors from Inaccuracies using the `theme.error` color for Error items and an orange accent for Inaccuracy items.
5. THE Detail_Modal SHALL display a "Source Grounding" section showing the Grounding_Score formatted as a decimal value and the Grounding_Quality label.
6. THE Detail_Modal SHALL display a list of per-chunk rerank scores, each showing the source filename, chunk index, and relevance score from the ScoredChunk.
7. WHEN the user clicks a close button or clicks outside the Detail_Modal, THE Detail_Modal SHALL close.
8. WHEN the user presses the Escape key while the Detail_Modal is open, THE Detail_Modal SHALL close.
9. THE Detail_Modal SHALL trap keyboard focus while open and return focus to the Confidence_Icon when closed, following WAI-ARIA dialog best practices.
10. THE Detail_Modal SHALL use inline styles from the shared `theme` object with rounded corners and a semi-transparent backdrop.
11. WHEN the user clicks a green Confidence_Icon, THE Detail_Modal SHALL NOT open (green indicates no significant issues).

### Requirement 6: Integrate Verification into Pipeline

**User Story:** As a user, I want the verification to happen automatically after each response without slowing down the initial answer display, so that I see the answer immediately and the confidence indicator appears shortly after.

#### Acceptance Criteria

1. WHEN the RAG_Pipeline completes the generate step, THE App SHALL display the assistant message immediately without waiting for verification.
2. WHEN the assistant message is displayed, THE App SHALL initiate the Confidence_Verifier call asynchronously, passing both the generated response and the reranked ScoredChunks (with their relevance scores) from the rerank step.
3. WHEN the Confidence_Verifier returns a Verification_Result, THE App SHALL update the corresponding assistant message with the Verification_Result, causing the Confidence_Icon to transition from the loading state to the resolved Confidence_Level.
4. THE RAG_Pipeline step callback SHALL report a `verify` step with statuses `loading` and `done` (or `error`) in the Pipeline Panel.
5. IF the verification step fails, THEN THE App SHALL display the assistant message with a default green Confidence_Icon and log the failure to the console.
6. THE RAG_Pipeline SHALL pass the reranked ScoredChunks (including their rerank relevance scores) through to the Confidence_Verifier without requiring an additional API call to the Rerank_Model.

### Requirement 7: Support Bilingual Verification UI

**User Story:** As a user, I want the confidence indicator tooltips, modal text, labels, and grounding quality descriptions to appear in my selected language, so that the feature is consistent with the rest of the bilingual interface.

#### Acceptance Criteria

1. THE Hover_Tooltip text SHALL use translations from the `translations` object keyed by the active language, including the Grounding_Quality label (strong, moderate, weak) and the "Source grounding" prefix.
2. THE Detail_Modal labels (title, section headings, close button, "Source Grounding" section heading, Grounding_Quality label) SHALL use translations from the `translations` object keyed by the active language.
3. WHEN the user switches language, THE Hover_Tooltip and Detail_Modal SHALL immediately reflect the new language without requiring a new verification call.

### Requirement 8: Serialize and Parse Verification Results

**User Story:** As a developer, I want the Verification_Result to be serializable to JSON and parseable back, so that results can be reliably transmitted and stored.

#### Acceptance Criteria

1. THE Confidence_Verifier SHALL produce Verification_Results that are valid JSON-serializable objects, including the Grounding_Score and per-chunk rerank scores.
2. FOR ALL valid Verification_Results, serializing to JSON and then parsing back SHALL produce an equivalent Verification_Result including the Grounding_Score and per-chunk scores (round-trip property).
3. THE Confidence_Verifier parser SHALL reject JSON objects missing required fields (errors array, inaccuracies array) by returning a default empty Verification_Result with a Grounding_Score of zero.
4. THE Confidence_Verifier parser SHALL reject JSON objects where the errors or inaccuracies arrays contain items missing required fields (quote, explanation) by filtering out malformed items.
