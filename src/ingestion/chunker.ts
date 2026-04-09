import { Chunk, SourceReference } from '../shared/types';

export function chunkText(
  text: string,
  filename: string,
  // 500 tokens (~2000 chars) balances context richness vs. embedding noise.
  // Smaller chunks (e.g. 128–256 tokens) improve precision but may lose surrounding context.
  // Larger chunks (e.g. 1000+ tokens) preserve context but dilute relevance scores.
  maxTokens: number = 500,
  // Overlap ensures sentences split across chunk boundaries still appear in at least one full chunk.
  // 50 tokens (~200 chars) is a common default; increase if your content has long, dense paragraphs.
  overlapTokens: number = 50
): Chunk[] {
  if (!text) return [];

  // Approximation: 1 token ≈ 4 characters (works well for English prose).
  // For precise token counts, use a tokenizer like tiktoken — but adds a dependency and latency.
  const chunkSize = maxTokens * 4;
  const overlapSize = overlapTokens * 4;
  const stepSize = chunkSize - overlapSize;

  const chunks: Chunk[] = [];

  if (text.length <= chunkSize) {
    const source: SourceReference = { filename, chunkIndex: 0 };
    return [{ text, source }];
  }

  let chunkIndex = 0;
  for (let start = 0; start < text.length; start += stepSize) {
    const end = Math.min(start + chunkSize, text.length);
    const source: SourceReference = { filename, chunkIndex };
    chunks.push({ text: text.slice(start, end), source });
    chunkIndex++;
    if (end === text.length) break;
  }

  return chunks;
}
