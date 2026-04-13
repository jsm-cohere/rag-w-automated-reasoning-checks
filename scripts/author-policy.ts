import 'dotenv/config';
import fs from 'fs';
import { CohereClientV2 } from 'cohere-ai';
import {
  type PolicyFile,
  validatePolicyFile,
  PolicyValidationError,
} from '../src/shared/policySchema';

/**
 * Uses Cohere Command to extract a draft PolicyFile from source text.
 * The model identifies domain concepts as typed variables and expresses
 * business rules as logical expressions referencing those variables.
 */
export async function authorPolicy(
  sourceText: string,
  apiKey: string
): Promise<PolicyFile> {
  const cohere = new CohereClientV2({ token: apiKey });

  const systemPrompt = `You are a policy extraction assistant. Read the provided source text and produce a JSON object conforming to the PolicyFile schema.

Your task:
1. Identify domain concepts in the text and model them as typed variables. Each variable has:
   - "name": a camelCase identifier
   - "type": one of "string", "number", "boolean", or "enum"
   - "enumValues": (required only when type is "enum") an array of allowed string values

2. Express business rules found in the text as logical expressions referencing those variables. Each rule has:
   - "id": a short identifier like "R1", "R2", etc.
   - "description": a human-readable summary of the rule
   - "expression": a logical expression using the syntax below
   - "variables": an array of variable names referenced by this rule

Expression syntax:
- Comparisons: >, <, >=, <=, ==, !=
- Logical operators: && (and), || (or), ! (not), => (implication)
- Variable references by name
- Literal values: numbers, booleans (true/false), quoted strings for enum values (e.g. 'satellite')

Output a single JSON object with fields: "version" (string), "description" (string), "variables" (array), "rules" (array).
Every rule's "variables" array must only reference variable names defined in the "variables" array.
If a variable is of type "enum", you must provide a non-empty "enumValues" array.`;

  const response = await cohere.chat({
    model: 'command-a-03-2025',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: sourceText },
    ],
    responseFormat: {
      type: 'json_object',
      jsonSchema: {
        type: 'object',
        required: ['version', 'description', 'variables', 'rules'],
        properties: {
          version: { type: 'string' },
          description: { type: 'string' },
          variables: {
            type: 'array',
            items: {
              type: 'object',
              required: ['name', 'type'],
              properties: {
                name: { type: 'string' },
                type: { type: 'string', enum: ['string', 'number', 'boolean', 'enum'] },
                enumValues: { type: 'array', items: { type: 'string' } },
              },
            },
          },
          rules: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'description', 'expression', 'variables'],
              properties: {
                id: { type: 'string' },
                description: { type: 'string' },
                expression: { type: 'string' },
                variables: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
    },
  });

  const firstBlock = response.message?.content?.[0];
  const rawText =
    firstBlock && 'text' in firstBlock ? (firstBlock as { text: string }).text : '{}';
  const parsed = JSON.parse(rawText);

  // Validate against the PolicyFile schema
  const policyFile = validatePolicyFile(parsed);

  // Override version to draft
  policyFile.version = '0.1.0-draft';

  return policyFile;
}


// --- CLI entry point ---

async function main(): Promise<void> {
  const apiKey = process.env.COHERE_API_KEY || process.env.VITE_COHERE_API_KEY;
  if (!apiKey) {
    console.error(
      'Error: COHERE_API_KEY (or VITE_COHERE_API_KEY) is missing. Add it to your .env file.'
    );
    process.exit(1);
  }

  const args = process.argv.slice(2);
  let sourceFilePath: string | undefined;
  let outputPath: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--output' || args[i] === '-o') {
      outputPath = args[++i];
    } else if (!sourceFilePath) {
      sourceFilePath = args[i];
    }
  }

  // Read source text from file or stdin
  let sourceText: string;
  if (sourceFilePath) {
    if (!fs.existsSync(sourceFilePath)) {
      console.error(`Error: Source file not found: ${sourceFilePath}`);
      process.exit(1);
    }
    sourceText = fs.readFileSync(sourceFilePath, 'utf-8');
  } else {
    // Read from stdin
    sourceText = fs.readFileSync(0, 'utf-8');
  }

  if (!sourceText.trim()) {
    console.error('Error: Source text is empty.');
    process.exit(1);
  }

  try {
    const policyFile = await authorPolicy(sourceText, apiKey);
    const json = JSON.stringify(policyFile, null, 2);

    if (outputPath) {
      fs.writeFileSync(outputPath, json, 'utf-8');
      console.error(`Policy file written to ${outputPath}`);
    } else {
      process.stdout.write(json + '\n');
    }
  } catch (error) {
    if (error instanceof PolicyValidationError) {
      console.error(`Policy validation failed:\n  ${error.issues.join('\n  ')}`);
    } else {
      console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Policy authoring failed:', err);
  process.exit(1);
});
