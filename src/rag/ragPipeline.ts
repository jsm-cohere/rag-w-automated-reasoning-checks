import { VectorStore, RAGResult } from '../shared/types';
import { retrieve } from './retriever';
import { rerank } from './reranker';
import { generate } from './generator';

export async function runQuery(
  query: string,
  store: VectorStore,
  apiKey: string
): Promise<RAGResult> {
  const candidates = await retrieve(query, store, apiKey);
  const reranked = await rerank(query, candidates, apiKey);
  const result = await generate(query, reranked, apiKey);
  return result;
}
