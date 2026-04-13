import type { ScoredChunk } from '../shared/types';
import type {
  PolicyFile,
  VerificationInput,
  SMTResult,
  Assignment,
} from '../shared/policySchema';
import { CohereClientV2 } from 'cohere-ai';

/** Configuration for the multi-run translation step. */
export interface TranslationConfig {
  /** Number of independent Cohere Command runs (default: 3). */
  runs: number;
  /** Minimum confidence score to proceed to SMT validation (default: 0.7). */
  confidenceThreshold: number;
}

const DEFAULT_CONFIG: TranslationConfig = {
  runs: 3,
  confidenceThreshold: 0.3,
};

/**
 * Builds the system prompt for the translation step.
 * Instructs the model to map chunk facts → premises and answer assertions → claims.
 */
function buildSystemPrompt(policy: PolicyFile): string {
  const variableDescriptions = policy.variables
    .map((v) => {
      let desc = `- ${v.name} (${v.type})`;
      if (v.type === 'enum' && v.enumValues) {
        desc += `: one of ${v.enumValues.map((e) => `"${e}"`).join(', ')}`;
      }
      return desc;
    })
    .join('\n');

  return (
    'You are a precise variable-assignment extractor. You are given a generated answer ' +
    'and a list of typed policy variables.\n\n' +
    'Your task:\n' +
    '1. Identify ASSERTIONS made in the generated answer and map them to variable assignments as "claims".\n' +
    '2. Each assignment must use a variable name from the list below and a value that matches its declared type.\n' +
    '3. Only use variable names from the list. Do not invent new variables.\n' +
    '4. For boolean variables, use true or false.\n' +
    '5. For number variables, use a numeric value.\n' +
    '6. For enum variables, use one of the allowed enum values as a string.\n' +
    '7. For string variables, use a string value.\n' +
    '8. CRITICAL: Each variable name must appear AT MOST ONCE in claims. ' +
    'If the text mentions multiple possible values for a variable (e.g., listing all options), ' +
    'pick the single value that the text most strongly asserts or recommends. ' +
    'If no single value is asserted, skip that variable entirely.\n' +
    '9. Only extract variables where the answer makes a clear factual statement or assertion. ' +
    'Do not extract variables just because they are mentioned in a list or definition.\n' +
    '10. The answer may be in any language (e.g., French). Match the meaning, not the exact words, to the variable names.\n\n' +
    'Available policy variables:\n' +
    variableDescriptions + '\n\n' +
    'Return a JSON object with two arrays: "premises" (leave empty) and "claims". ' +
    'Each element in claims has "variableName" (string) and "value" (string). ' +
    'IMPORTANT: Always encode the value as a string, even for numbers and booleans. ' +
    'For example: {"variableName": "count", "value": "5"}, {"variableName": "active", "value": "true"}.'
  );
}

/**
 * Builds the JSON schema for the Cohere responseFormat,
 * matching the VerificationInput structure.
 *
 * Note: Cohere's structured output requires concrete types.
 * We use string for all values and parse them back to the correct type after.
 */
function buildJsonSchema(): Record<string, unknown> {
  const assignmentSchema = {
    type: 'object',
    required: ['variableName', 'value'],
    properties: {
      variableName: { type: 'string' },
      value: { type: 'string' },
    },
  };

  return {
    type: 'object',
    required: ['premises', 'claims'],
    properties: {
      premises: { type: 'array', items: assignmentSchema },
      claims: { type: 'array', items: assignmentSchema },
    },
  };
}

/**
 * Coerces a string value to the correct type based on the policy variable definition.
 */
function coerceValue(
  rawValue: unknown,
  variableName: string,
  policy: PolicyFile
): string | number | boolean {
  const str = String(rawValue);
  const variable = policy.variables.find((v) => v.name === variableName);
  if (!variable) return str;

  switch (variable.type) {
    case 'boolean':
      return str.toLowerCase() === 'true';
    case 'number': {
      const num = Number(str);
      return isNaN(num) ? str : num;
    }
    case 'enum':
    case 'string':
    default:
      return str;
  }
}

/**
 * Executes a single Cohere Command translation run.
 * Returns a parsed VerificationInput or null on failure.
 */
async function executeSingleRun(
  cohere: CohereClientV2,
  systemPrompt: string,
  userContent: string,
  jsonSchema: Record<string, unknown>,
  policy: PolicyFile
): Promise<VerificationInput | null> {
  try {
    const response = await cohere.chat({
      model: 'command-a-03-2025',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      responseFormat: {
        type: 'json_object',
        jsonSchema,
      },
    });

    const firstBlock = response.message?.content?.[0];
    const rawText =
      firstBlock && 'text' in firstBlock
        ? (firstBlock as { text: string }).text
        : '{}';
    const parsed = JSON.parse(rawText);

    if (!Array.isArray(parsed.premises) || !Array.isArray(parsed.claims)) {
      console.warn('Translation run returned invalid structure, skipping.');
      return null;
    }

    const premises: Assignment[] = parsed.premises
      .filter(
        (a: unknown) =>
          typeof a === 'object' &&
          a !== null &&
          typeof (a as Record<string, unknown>).variableName === 'string' &&
          (a as Record<string, unknown>).value !== undefined
      )
      .map((a: Record<string, unknown>) => ({
        variableName: a.variableName as string,
        value: coerceValue(a.value, a.variableName as string, policy),
      }));

    const claims: Assignment[] = parsed.claims
      .filter(
        (a: unknown) =>
          typeof a === 'object' &&
          a !== null &&
          typeof (a as Record<string, unknown>).variableName === 'string' &&
          (a as Record<string, unknown>).value !== undefined
      )
      .map((a: Record<string, unknown>) => ({
        variableName: a.variableName as string,
        value: coerceValue(a.value, a.variableName as string, policy),
      }));

    return { premises, claims };
  } catch (error) {
    console.warn('Translation run failed:', error);
    return null;
  }
}

/**
 * Deduplicates assignments so each variable name appears at most once.
 * Keeps the first occurrence.
 */
function deduplicateAssignments(assignments: Assignment[]): Assignment[] {
  const seen = new Set<string>();
  return assignments.filter((a) => {
    if (seen.has(a.variableName)) return false;
    seen.add(a.variableName);
    return true;
  });
}

/**
 * Filters a VerificationInput to only include assignments whose variableName
 * exists in the policy schema, and deduplicates so each variable appears once.
 * Logs warnings for discarded variables.
 */
export function filterToSchema(
  input: VerificationInput,
  policy: PolicyFile
): VerificationInput {
  const validNames = new Set(policy.variables.map((v) => v.name));

  const filterAssignments = (assignments: Assignment[]): Assignment[] =>
    assignments.filter((a) => {
      if (!validNames.has(a.variableName)) {
        console.warn(
          `Discarding variable "${a.variableName}" — not present in policy schema.`
        );
        return false;
      }
      return true;
    });

  return {
    premises: deduplicateAssignments(filterAssignments(input.premises)),
    claims: deduplicateAssignments(filterAssignments(input.claims)),
  };
}

/**
 * Computes the multi-run agreement confidence score and the majority-vote
 * VerificationInput from an array of successful translation runs.
 *
 * Algorithm:
 * 1. For each unique (variableName, value) pair across all runs, count occurrences.
 * 2. Group by variableName; the majority value is the one appearing in > N/2 runs.
 * 3. confidenceScore = (# of assignments with majority agreement) / (total unique assignments).
 * 4. The agreed VerificationInput contains only majority-vote assignments.
 */
export function computeAgreement(
  runs: VerificationInput[],
  totalRuns: number
): {
  confidenceScore: number;
  agreedInput: VerificationInput;
} {
  const majorityThreshold = totalRuns / 2;

  // Collect all assignments across runs, tagged by category (premise/claim)
  type TaggedAssignment = { category: 'premise' | 'claim'; variableName: string; value: string | number | boolean };

  // Build a map: "category:variableName:value" → count
  const assignmentCounts = new Map<string, { count: number; assignment: TaggedAssignment }>();

  for (const run of runs) {
    // Track unique assignments per run to avoid double-counting
    const seenInRun = new Set<string>();

    for (const premise of run.premises) {
      const key = `premise:${premise.variableName}:${JSON.stringify(premise.value)}`;
      if (seenInRun.has(key)) continue;
      seenInRun.add(key);
      const existing = assignmentCounts.get(key);
      if (existing) {
        existing.count++;
      } else {
        assignmentCounts.set(key, {
          count: 1,
          assignment: { category: 'premise', variableName: premise.variableName, value: premise.value },
        });
      }
    }

    for (const claim of run.claims) {
      const key = `claim:${claim.variableName}:${JSON.stringify(claim.value)}`;
      if (seenInRun.has(key)) continue;
      seenInRun.add(key);
      const existing = assignmentCounts.get(key);
      if (existing) {
        existing.count++;
      } else {
        assignmentCounts.set(key, {
          count: 1,
          assignment: { category: 'claim', variableName: claim.variableName, value: claim.value },
        });
      }
    }
  }

  const totalUniqueAssignments = assignmentCounts.size;
  if (totalUniqueAssignments === 0) {
    return {
      confidenceScore: 0,
      agreedInput: { premises: [], claims: [] },
    };
  }

  let majorityCount = 0;
  const agreedPremises: Assignment[] = [];
  const agreedClaims: Assignment[] = [];

  for (const { count, assignment } of assignmentCounts.values()) {
    if (count > majorityThreshold) {
      majorityCount++;
      const a: Assignment = { variableName: assignment.variableName, value: assignment.value };
      if (assignment.category === 'premise') {
        agreedPremises.push(a);
      } else {
        agreedClaims.push(a);
      }
    }
  }

  const confidenceScore = majorityCount / totalUniqueAssignments;

  return {
    confidenceScore,
    agreedInput: { premises: agreedPremises, claims: agreedClaims },
  };
}

/**
 * Translates an answer + chunks into variable assignments against a policy.
 * Runs Cohere Command `config.runs` times and computes agreement.
 *
 * Returns either:
 * - An SMTResult with verdict LOW_CONFIDENCE (if confidence is below threshold or too few runs succeed)
 * - A VerificationInput with the agreed majority-vote assignments (ready for SMT validation)
 */
export async function translate(
  answer: string,
  chunks: ScoredChunk[],
  policy: PolicyFile,
  apiKey: string,
  config?: Partial<TranslationConfig>
): Promise<SMTResult | VerificationInput> {
  const mergedConfig: TranslationConfig = { ...DEFAULT_CONFIG, ...config };

  const cohere = new CohereClientV2({ token: apiKey });
  const systemPrompt = buildSystemPrompt(policy);
  const jsonSchema = buildJsonSchema();

  const userContent = `Generated Answer:\n${answer}`;

  // Execute N independent runs in parallel
  const runPromises: Promise<VerificationInput | null>[] = [];
  for (let i = 0; i < mergedConfig.runs; i++) {
    runPromises.push(executeSingleRun(cohere, systemPrompt, userContent, jsonSchema, policy));
  }

  const rawResults = await Promise.all(runPromises);

  // Filter out failed runs
  const successfulRuns = rawResults.filter(
    (r): r is VerificationInput => r !== null
  );

  // If fewer than 2 successful runs, return LOW_CONFIDENCE
  if (successfulRuns.length < 2) {
    const rawAssignments: VerificationInput =
      successfulRuns.length > 0
        ? filterToSchema(successfulRuns[0], policy)
        : { premises: [], claims: [] };

    return {
      verdict: 'LOW_CONFIDENCE',
      confidenceScore: 0,
      supportingRules: [],
      contradictingRules: [],
      rawAssignments,
    };
  }

  // Filter each run to only include valid policy variables
  const filteredRuns = successfulRuns.map((run) => filterToSchema(run, policy));

  // Compute agreement across filtered runs
  const { confidenceScore, agreedInput } = computeAgreement(
    filteredRuns,
    mergedConfig.runs
  );

  // If confidence is below threshold, return LOW_CONFIDENCE
  if (confidenceScore < mergedConfig.confidenceThreshold) {
    return {
      verdict: 'LOW_CONFIDENCE',
      confidenceScore,
      supportingRules: [],
      contradictingRules: [],
      rawAssignments: filteredRuns[0],
    };
  }

  // Return the agreed VerificationInput for SMT validation
  return agreedInput;
}
