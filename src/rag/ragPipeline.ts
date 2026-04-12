import { VectorStore, RAGResult, StepStatus, Language } from '../shared/types';
import { retrieve } from './retriever';
import { rerank } from './reranker';
import { generate } from './generator';

export type StepCallback = (stepId: string, status: StepStatus, detail?: string) => void;

export async function runQuery(
  query: string,
  store: VectorStore,
  apiKey: string,
  language: Language = 'en',
  onStep?: StepCallback,
): Promise<RAGResult> {
  const notify = (id: string, status: StepStatus, detail?: string) => onStep?.(id, status, detail);

  notify('embed', 'loading');
  const candidates = await retrieve(query, store, apiKey, language);
  notify('embed', 'done', `${candidates.length} candidates found`);

  notify('rerank', 'loading');
  const reranked = await rerank(query, candidates, apiKey);
  notify('rerank', 'done', `Top ${reranked.length} chunks selected`);

  notify('generate', 'loading');
  const result = await generate(query, reranked, apiKey);
  notify('generate', 'done', `Answer generated`);

  return { ...result, rerankedChunks: reranked };
}
