import { Chunk, EmbeddedChunk } from '../shared/types';
import { CohereClient } from 'cohere-ai';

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
      model: 'embed-english-v3.0',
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
