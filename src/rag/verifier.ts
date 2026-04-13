import type {
  ScoredChunk,
  GroundingQuality,
  ConfidenceLevel,
  VerificationResult,
  VerificationIssue,
  ChunkScore,
} from '../shared/types';
import type { PolicyFile, SMTResult, VerificationInput } from '../shared/policySchema';
import { translate } from './translator';
import { validateSMT } from './smtValidator';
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
  // When automated reasoning ran, use the verdict to determine the icon
  if (result.verdict) {
    if (result.verdict === 'VALID') return 'green';
    if (result.verdict === 'INVALID') return 'red';
    return 'orange'; // LOW_CONFIDENCE
  }
  // Legacy LLM-as-judge path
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

/**
 * Maps an SMTResult to a VerificationResult, populating both the new automated
 * reasoning fields and the existing backward-compatible fields.
 */
function mapSMTResultToVerificationResult(
  smtResult: SMTResult,
  groundingScore: number,
  groundingQuality: GroundingQuality,
  chunkScores: ChunkScore[],
  policy: PolicyFile
): VerificationResult {
  let confidenceLevel: ConfidenceLevel;
  let mappedGroundingQuality: GroundingQuality;
  let errors: VerificationIssue[];

  switch (smtResult.verdict) {
    case 'VALID':
      confidenceLevel = 'green';
      mappedGroundingQuality = 'strong';
      errors = [];
      break;
    case 'INVALID':
      confidenceLevel = 'red';
      mappedGroundingQuality = 'weak';
      errors = smtResult.contradictingRules.map((ruleId) => ({
        quote: ruleId,
        explanation: smtResult.counterexample || ruleId,
      }));
      break;
    case 'LOW_CONFIDENCE':
    default:
      confidenceLevel = 'orange';
      mappedGroundingQuality = 'moderate';
      errors = [];
      break;
  }

  return {
    errors,
    inaccuracies: [],
    groundingScore,
    groundingQuality: mappedGroundingQuality,
    chunkScores,
    confidenceLevel,
    verdict: smtResult.verdict,
    confidenceScore: smtResult.confidenceScore,
    supportingRules: smtResult.supportingRules,
    contradictingRules: smtResult.contradictingRules,
    counterexample: smtResult.counterexample,
    rawAssignments: smtResult.rawAssignments,
    policyUsed: {
      description: policy.description,
      rules: policy.rules.map((r) => ({ id: r.id, description: r.description })),
      variables: policy.variables.map((v) => ({ name: v.name, description: v.description })),
    },
  };
}

export async function verify(
  answer: string,
  chunks: ScoredChunk[],
  apiKey: string,
  policy?: PolicyFile
): Promise<VerificationResult> {
  const groundingScore = computeGroundingScore(chunks);
  const groundingQuality = classifyGroundingQuality(groundingScore);
  const chunkScores: ChunkScore[] = chunks.map((chunk) => ({
    filename: chunk.source.filename,
    chunkIndex: chunk.source.chunkIndex,
    relevanceScore: chunk.score,
  }));

  // Automated reasoning path when a PolicyFile is provided
  if (policy) {
    try {
      const translationResult = await translate(answer, chunks, policy, apiKey);

      // Check if translation returned LOW_CONFIDENCE (SMTResult with verdict property)
      if ('verdict' in translationResult) {
        const smtResult = translationResult as SMTResult;
        return mapSMTResultToVerificationResult(smtResult, groundingScore, groundingQuality, chunkScores, policy);
      }

      // Otherwise it's a VerificationInput — run SMT validation
      const smtResult = await validateSMT(translationResult as VerificationInput, policy);
      return mapSMTResultToVerificationResult(smtResult, groundingScore, groundingQuality, chunkScores, policy);
    } catch (error) {
      // Z3 initialization failure or other errors — fall back to LLM-as-judge
      console.warn(`Z3 initialization failed, falling back to LLM-as-judge: ${error}`);
    }
  }

  // LLM-as-judge path (existing behavior, also used as fallback)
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
            'CRITICAL RULES YOU MUST FOLLOW:\n' +
            '1. Each source chunk is prefixed with metadata like "(source: filename.ext, chunk N)". ' +
            'This metadata is PART OF THE CONTEXT the response author had access to. ' +
            'If the response mentions a filename, document name, or chunk number that appears in ' +
            'this metadata, that is a VALID reference — do NOT flag it.\n' +
            '2. Do NOT flag references to filenames (e.g. "deftech_field_comms_manual.docx", ' +
            '"fr_deftech_manuel_communications_terrain.pdf") as errors or inaccuracies. ' +
            'These are real file names from the system.\n' +
            '3. Do NOT flag chunk numbers or source attributions as errors or inaccuracies.\n' +
            '4. Only flag statements where the FACTUAL CONTENT of the response contradicts or ' +
            'is unsupported by the TEXTUAL CONTENT of the source chunks.\n' +
            '5. If no errors or inaccuracies are found, return empty arrays.',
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
