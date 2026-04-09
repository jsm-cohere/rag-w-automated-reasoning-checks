import { ScoredChunk } from '../shared/types';
import { CohereClient } from 'cohere-ai';

export async function rerank(
  query: string,
  candidates: ScoredChunk[],
  apiKey: string,
  topN: number = 5
): Promise<ScoredChunk[]> {
  try {
    const cohere = new CohereClient({ token: apiKey });

    const response = await cohere.rerank({
      // rerank-english-v3.0: cross-encoder model — scores query and document together rather than
      // independently, giving much higher precision than cosine similarity alone.
      // Alternatives:
      //   - rerank-multilingual-v3.0: same approach, supports 100+ languages
      //   - rerank-english-v2.0: older, lower accuracy, kept for legacy compatibility
      //   - No reranker: skip this step and pass cosine-ranked candidates directly to the generator;
      //     faster and cheaper but noticeably less relevant results, especially for longer documents
      model: 'rerank-english-v3.0',
      query,
      documents: candidates.map(c => c.text),
      // topN controls how many chunks reach the generator. Fewer = cheaper + faster generation,
      // but risks dropping relevant context. 5 is a common default for focused Q&A.
      topN,
    });

    return response.results.map(result => ({
      ...candidates[result.index],
      score: result.relevanceScore,
    }));
  } catch (error) {
    console.error(error);
    return candidates.slice(0, topN);
  }
}
