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

export type ConfidenceLevel = 'green' | 'orange' | 'red';
export type GroundingQuality = 'strong' | 'moderate' | 'weak';

export interface VerificationIssue {
  quote: string;
  explanation: string;
}

export interface ChunkScore {
  filename: string;
  chunkIndex: number;
  relevanceScore: number;
}

export interface VerificationResult {
  errors: VerificationIssue[];
  inaccuracies: VerificationIssue[];
  groundingScore: number;
  groundingQuality: GroundingQuality;
  chunkScores: ChunkScore[];
  confidenceLevel: ConfidenceLevel;

  // Optional fields (populated when PolicyFile is used)
  verdict?: 'VALID' | 'INVALID' | 'LOW_CONFIDENCE';
  confidenceScore?: number;
  supportingRules?: string[];
  contradictingRules?: string[];
  counterexample?: string;
  rawAssignments?: {
    premises: { variableName: string; value: string | number | boolean }[];
    claims: { variableName: string; value: string | number | boolean }[];
  };
  /** The policy file used for verification (for UI display). */
  policyUsed?: {
    description: string;
    rules: { id: string; description: string }[];
    variables: { name: string; description?: string }[];
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceReference[];
  verification?: VerificationResult | null;
  timestamp: Date;
}

export interface RAGResult {
  answer: string;
  sources: SourceReference[];
  rerankedChunks?: ScoredChunk[];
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
