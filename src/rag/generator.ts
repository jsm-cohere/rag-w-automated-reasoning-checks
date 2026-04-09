import { ScoredChunk, GeneratorResponse, SourceReference } from '../shared/types';
import { CohereClientV2 } from 'cohere-ai';

export async function generate(
  query: string,
  chunks: ScoredChunk[],
  apiKey: string
): Promise<GeneratorResponse> {
  const cohere = new CohereClientV2({ token: apiKey });

  const contextBlocks = chunks
    .map((chunk, i) =>
      `[${i + 1}] (source: ${chunk.source.filename}, chunk ${chunk.source.chunkIndex})\n${chunk.text}`
    )
    .join('\n\n');

  const response = await cohere.chat({
    model: 'command-a-03-2025',
    messages: [
      {
        role: 'system',
        content:
          'You are a precise assistant. Answer ONLY using the provided context. ' +
          'Be accurate and traceable — reference the context when possible. ' +
          'If the context does not contain the answer, say so clearly.',
      },
      {
        role: 'user',
        content: `Question: ${query}\n\nContext:\n${contextBlocks}`,
      },
    ],
  });

  const answer = response.message.content?.[0]?.text ?? '';
  const sources: SourceReference[] = chunks.map(chunk => ({
    filename: chunk.source.filename,
    chunkIndex: chunk.source.chunkIndex,
    text: chunk.text,
  }));

  return { answer, sources };
}
