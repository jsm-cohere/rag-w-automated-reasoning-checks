import { Chunk, SourceReference } from '../shared/types';

export function chunkText(
  text: string,
  filename: string,
  maxTokens: number = 500,
  overlapTokens: number = 50
): Chunk[] {
  if (!text) return [];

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
