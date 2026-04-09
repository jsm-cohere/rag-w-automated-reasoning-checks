import { Chunk, EmbeddedChunk } from '../shared/types';
import { CohereClient } from 'cohere-ai';

// 96 is Cohere's maximum texts-per-request limit for the embed endpoint.
// Batching at the max reduces API round-trips during ingestion.
const BATCH_SIZE = 96;

export async function embedChunks(chunks: Chunk[], apiKey: string): Promise<EmbeddedChunk[]> {
  const cohere = new CohereClient({ token: apiKey });
  const results: EmbeddedChunk[] = [];

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((c) => c.text);

    console.log("texts ******************************")
    console.dir(texts)
    console.log("texts ******************************")

    const response = await cohere.embed({
      // embed-english-v3.0: highest accuracy for English-only content, 1024-dim vectors.
      // Alternatives:
      //   - embed-multilingual-v3.0: supports 100+ languages, same dimensionality, slightly lower English accuracy
      //   - embed-english-light-v3.0 / embed-multilingual-light-v3.0: 384-dim, faster and cheaper, lower accuracy
      model: 'embed-english-v3.0',
      // search_document tells Cohere this text will be stored and searched against later.
      // Use search_query when embedding the user's query (see retriever.ts) — the model
      // applies different internal transformations for each role to improve retrieval quality.
      inputType: 'search_document',
      texts,
    });

    const embeddings = response.embeddings as number[][];

    console.log("embeddings ******************************")
    console.dir(embeddings)
    console.log("embeddings ******************************")

    for (let j = 0; j < batch.length; j++) {
      results.push({
        text: batch[j].text,
        embedding: embeddings[j],
        source: batch[j].source,
      });
    }
  }

  return results;
}
