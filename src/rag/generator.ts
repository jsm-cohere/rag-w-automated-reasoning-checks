import { ScoredChunk, GeneratorResponse, SourceReference } from '../shared/types';
import { CohereClient } from 'cohere-ai';

export async function generate(
  query: string,
  chunks: ScoredChunk[],
  apiKey: string
): Promise<GeneratorResponse> {
  const cohere = new CohereClient({ token: apiKey });

  const systemPrompt =
    'You are a precise assistant. Answer ONLY using the provided context. ' +
    'Be accurate and traceable — reference the context when possible. ' +
    'If the context does not contain the answer, say so clearly.';

  const contextBlocks = chunks
    .map((chunk, i) =>
      `[${i + 1}] (source: ${chunk.source.filename}, chunk ${chunk.source.chunkIndex})\n${chunk.text}`
    )
    .join('\n\n');

  const userMessage = `Question: ${query}\n\nContext:\n${contextBlocks}`;

  const response = await cohere.chat({
    model: 'command-r-plus',
    messages: [
      { role: 'SYSTEM', content: systemPrompt },
      { role: 'USER', content: userMessage },
    ],
  });

  const answer = response.text ?? '';

  const sources: SourceReference[] = chunks.map(chunk => chunk.source);

  return { answer, sources };
}
