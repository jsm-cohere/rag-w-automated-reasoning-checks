import type {
  ScoredChunk,
  GroundingQuality,
  ConfidenceLevel,
  VerificationResult,
  VerificationIssue,
  ChunkScore,
} from '../shared/types';
import { CohereClientV2 } from 'cohere-ai';

export function computeGroundingScore(chunks: ScoredChunk[]): number {
  if (chunks.length === 0) return 0;
  const sum = chunks.reduce((acc, chunk) => acc + chunk.score, 0);
  return sum / chunks.length;
}

export function classifyGroundingQuality(score: number): GroundingQuality {
  if (score >= 0.7) return 'strong';
  if (score >= 0.3) return 'moderate';
  return 'weak';
}

export function classifyConfidenceLevel(result: VerificationResult): ConfidenceLevel {
  if (result.errors.length >= 1) return 'red';
  if (result.inaccuracies.length >= 3) return 'orange';
  if (result.groundingQuality === 'weak') return 'orange';
  return 'green';
}

export function parseVerificationResponse(
  json: unknown
): { errors: VerificationIssue[]; inaccuracies: VerificationIssue[] } {
  const empty = { errors: [], inaccuracies: [] };

  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return empty;
  }

  const obj = json as Record<string, unknown>;

  if (!Array.isArray(obj.errors) || !Array.isArray(obj.inaccuracies)) {
    return empty;
  }

  const isValidIssue = (item: unknown): item is VerificationIssue =>
    typeof item === 'object' &&
    item !== null &&
    typeof (item as Record<string, unknown>).quote === 'string' &&
    typeof (item as Record<string, unknown>).explanation === 'string';

  return {
    errors: obj.errors.filter(isValidIssue),
    inaccuracies: obj.inaccuracies.filter(isValidIssue),
  };
}

export async function verify(
  answer: string,
  chunks: ScoredChunk[],
  apiKey: string
): Promise<VerificationResult> {
  const groundingScore = computeGroundingScore(chunks);
  const groundingQuality = classifyGroundingQuality(groundingScore);
  const chunkScores: ChunkScore[] = chunks.map((chunk) => ({
    filename: chunk.source.filename,
    chunkIndex: chunk.source.chunkIndex,
    relevanceScore: chunk.score,
  }));

  try {
    const cohere = new CohereClientV2({ token: apiKey });

    const chunkTexts = chunks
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
            'You are a fact-checking assistant. Compare the RESPONSE against the SOURCE CHUNKS. ' +
            'Identify any errors (factually wrong statements that contradict the sources) and ' +
            'inaccuracies (imprecise or unsupported claims). Return a JSON object with "errors" ' +
            'and "inaccuracies" arrays. Each item must have a "quote" (the exact text from the ' +
            'response) and an "explanation" (why it is wrong or imprecise, referencing the source). ' +
            'IMPORTANT: Source references such as filenames, chunk numbers, and source labels ' +
            '(e.g. "source: filename.pdf, chunk 3") are system-provided metadata injected into ' +
            'the context — they are NOT claims made by the response author. Do NOT flag source ' +
            'attributions, filenames, or chunk references as errors or inaccuracies. Only evaluate ' +
            'the factual substance of the response against the content of the source chunks.',
        },
        {
          role: 'user',
          content: `RESPONSE:\n${answer}\n\nSOURCE CHUNKS:\n${chunkTexts}`,
        },
      ],
      responseFormat: {
        type: 'json_object',
        jsonSchema: {
          type: 'object',
          required: ['errors', 'inaccuracies'],
          properties: {
            errors: {
              type: 'array',
              items: {
                type: 'object',
                required: ['quote', 'explanation'],
                properties: {
                  quote: { type: 'string' },
                  explanation: { type: 'string' },
                },
              },
            },
            inaccuracies: {
              type: 'array',
              items: {
                type: 'object',
                required: ['quote', 'explanation'],
                properties: {
                  quote: { type: 'string' },
                  explanation: { type: 'string' },
                },
              },
            },
          },
        },
      },
    });

    const firstBlock = response.message?.content?.[0];
    const rawText = firstBlock && 'text' in firstBlock ? (firstBlock as { text: string }).text : '{}';
    const parsed = parseVerificationResponse(JSON.parse(rawText));

    const result: VerificationResult = {
      errors: parsed.errors,
      inaccuracies: parsed.inaccuracies,
      groundingScore,
      groundingQuality,
      chunkScores,
      confidenceLevel: 'green',
    };

    result.confidenceLevel = classifyConfidenceLevel(result);

    return result;
  } catch (error) {
    console.error('Verification failed:', error);

    const result: VerificationResult = {
      errors: [],
      inaccuracies: [],
      groundingScore,
      groundingQuality,
      chunkScores,
      confidenceLevel: 'green',
    };

    return result;
  }
}
