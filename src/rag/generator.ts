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
    // command-a-03-2025: Cohere's most capable model as of early 2025. Best for complex,
    // multi-document reasoning over retrieved context.
    // Alternatives:
    //   - command-r-plus: slightly older flagship, lower cost, still strong for RAG
    //   - command-r: faster and cheaper, good for simpler Q&A with shorter context windows
    //   - command-r7b-12-2024: smallest/fastest, best for latency-sensitive or high-volume use cases
    // Trade-off: capability vs. cost/latency — command-a gives the best answers but is the most expensive.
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
