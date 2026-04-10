export type Language = 'en' | 'fr';

export interface SourceReference {
  filename: string;
  chunkIndex: number;
  text?: string;
}

export interface Chunk {
  text: string;
  source: SourceReference;
}

export interface EmbeddedChunk {
  text: string;
  embedding: number[];
  source: SourceReference;
}

export interface ScoredChunk extends EmbeddedChunk {
  score: number;
}

export interface VectorStore {
  version: string;
  createdAt: string;
  chunks: EmbeddedChunk[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceReference[];
  timestamp: Date;
}

export interface RAGResult {
  answer: string;
  sources: SourceReference[];
}

export interface GeneratorResponse {
  answer: string;
  sources: SourceReference[];
}

export type StepStatus = 'pending' | 'loading' | 'done' | 'error';

export interface PipelineStep {
  id: string;
  label: string;
  detail?: string;
  status: StepStatus;
}

export interface QueryTrace {
  id: string;
  querySnippet: string;
  steps: PipelineStep[];
}

export class VectorStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VectorStoreError';
  }
}
