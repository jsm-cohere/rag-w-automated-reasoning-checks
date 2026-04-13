/** A typed variable extracted from source documents. */
export interface Variable {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'enum';
  enumValues?: string[];
  description?: string;
}

/** A logical constraint over one or more variables. */
export interface Rule {
  id: string;
  description: string;
  expression: string;
  variables: string[];
}

/** A versioned, human-reviewable policy file. */
export interface PolicyFile {
  version: string;
  description: string;
  variables: Variable[];
  rules: Rule[];
}

/** A single variable assignment (key-value pair). */
export interface Assignment {
  variableName: string;
  value: string | number | boolean;
}

/** Structured input for the SMT validator. */
export interface VerificationInput {
  premises: Assignment[];
  claims: Assignment[];
}

/** The verdict type. */
export type VerificationVerdict = 'VALID' | 'INVALID' | 'LOW_CONFIDENCE';

/** Result from the SMT validator (or early LOW_CONFIDENCE exit). */
export interface SMTResult {
  verdict: VerificationVerdict;
  confidenceScore: number;
  supportingRules: string[];
  contradictingRules: string[];
  counterexample?: string;
  rawAssignments: VerificationInput;
}

/** Error thrown when a PolicyFile fails validation. */
export class PolicyValidationError extends Error {
  public readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid PolicyFile: ${issues.join('; ')}`);
    this.name = 'PolicyValidationError';
    this.issues = issues;
  }
}

/** Error thrown when a rule expression cannot be parsed. */
export class ExpressionParseError extends Error {
  public readonly ruleId: string;
  public readonly expression: string;
  public readonly position: number;
  public readonly expected: string;

  constructor(ruleId: string, expression: string, position: number, expected: string) {
    super(
      `Rule "${ruleId}": failed to parse expression at position ${position}. Expected ${expected}. Expression: "${expression}"`
    );
    this.name = 'ExpressionParseError';
    this.ruleId = ruleId;
    this.expression = expression;
    this.position = position;
    this.expected = expected;
  }
}

const VALID_VARIABLE_TYPES = ['string', 'number', 'boolean', 'enum'] as const;

/**
 * Validates a raw JSON value against the PolicyFile schema.
 * Throws PolicyValidationError with descriptive issues on failure.
 */
export function validatePolicyFile(json: unknown): PolicyFile {
  const issues: string[] = [];

  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new PolicyValidationError(['PolicyFile must be a non-null object']);
  }

  const obj = json as Record<string, unknown>;

  // Validate required top-level fields
  if (typeof obj.version !== 'string') {
    issues.push('Missing or invalid "version" field: must be a string');
  }
  if (typeof obj.description !== 'string') {
    issues.push('Missing or invalid "description" field: must be a string');
  }
  if (!Array.isArray(obj.variables)) {
    issues.push('Missing or invalid "variables" field: must be an array');
  }
  if (!Array.isArray(obj.rules)) {
    issues.push('Missing or invalid "rules" field: must be an array');
  }

  // If top-level structure is broken, bail early
  if (issues.length > 0) {
    throw new PolicyValidationError(issues);
  }

  const variables = obj.variables as unknown[];
  const rules = obj.rules as unknown[];
  const definedVariableNames = new Set<string>();

  // Validate each variable
  variables.forEach((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      issues.push(`variables[${i}]: must be a non-null object`);
      return;
    }
    const variable = v as Record<string, unknown>;

    if (typeof variable.name !== 'string' || variable.name.length === 0) {
      issues.push(`variables[${i}]: "name" must be a non-empty string`);
    } else {
      definedVariableNames.add(variable.name);
    }

    if (
      typeof variable.type !== 'string' ||
      !(VALID_VARIABLE_TYPES as readonly string[]).includes(variable.type)
    ) {
      issues.push(
        `variables[${i}]: "type" must be one of ${VALID_VARIABLE_TYPES.join(', ')}; got "${String(variable.type)}"`
      );
    }

    if (variable.type === 'enum') {
      if (
        !Array.isArray(variable.enumValues) ||
        variable.enumValues.length === 0 ||
        !variable.enumValues.every((ev: unknown) => typeof ev === 'string')
      ) {
        issues.push(
          `variables[${i}]: "enumValues" must be a non-empty array of strings when type is "enum"`
        );
      }
    }
  });

  // Validate each rule
  rules.forEach((r, i) => {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) {
      issues.push(`rules[${i}]: must be a non-null object`);
      return;
    }
    const rule = r as Record<string, unknown>;

    if (typeof rule.id !== 'string' || rule.id.length === 0) {
      issues.push(`rules[${i}]: "id" must be a non-empty string`);
    }
    if (typeof rule.description !== 'string') {
      issues.push(`rules[${i}]: "description" must be a string`);
    }
    if (typeof rule.expression !== 'string') {
      issues.push(`rules[${i}]: "expression" must be a string`);
    }
    if (!Array.isArray(rule.variables)) {
      issues.push(`rules[${i}]: "variables" must be an array`);
    } else {
      (rule.variables as unknown[]).forEach((varName, vi) => {
        if (typeof varName !== 'string') {
          issues.push(`rules[${i}].variables[${vi}]: must be a string`);
        } else if (!definedVariableNames.has(varName)) {
          issues.push(
            `rules[${i}].variables[${vi}]: references undefined variable "${varName}"`
          );
        }
      });
    }
  });

  if (issues.length > 0) {
    throw new PolicyValidationError(issues);
  }

  return json as PolicyFile;
}
