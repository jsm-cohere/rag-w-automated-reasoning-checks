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
      model: 'rerank-english-v3.0',
      query,
      documents: candidates.map(c => c.text),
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
