import { EmbeddedChunk, Language, ScoredChunk, VectorStore } from '../shared/types';
import { CohereClient } from 'cohere-ai';

/**
 * Cosine similarity measures the angle between two vectors, ignoring magnitude.
 * Chosen because Cohere embeddings encode semantic meaning as direction, not scale.
 *
 * Alternatives:
 *   - Dot product: faster, but biased toward higher-magnitude vectors (noisy without normalization)
 *   - Euclidean distance: intuitive for spatial data, but sensitive to magnitude and less effective for dense text embeddings
 *   - Manhattan distance: rarely used for dense embeddings; better suited to sparse/high-dimensional spaces
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }

  magA = Math.sqrt(magA);
  magB = Math.sqrt(magB);

  if (magA === 0 || magB === 0) return 0;

  return dot / (magA * magB);
}

export async function retrieve(
  query: string,
  store: VectorStore,
  apiKey: string,
  language: Language = 'en',
  topK: number = 20
): Promise<ScoredChunk[]> {
  const cohere = new CohereClient({ token: apiKey });

  // embed-multilingual-v3.0 is required when language === 'fr' so that the query
  // embedding is produced in the same semantic space as the FrenchVectorStore,
  // which was indexed using the same multilingual model. Mixing models would
  // corrupt cosine similarity scores and degrade retrieval quality.
  const embeddingModel =
    language === 'fr' ? 'embed-multilingual-v3.0' : 'embed-english-v3.0';

  const response = await cohere.embed({
    model: embeddingModel,
    inputType: 'search_query',
    texts: [query],
  });

  const queryEmbedding = (response.embeddings as number[][])[0];

  const scored: ScoredChunk[] = store.chunks.map((chunk: EmbeddedChunk) => ({
    ...chunk,
    score: cosineSimilarity(queryEmbedding, chunk.embedding),
  }));

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}
