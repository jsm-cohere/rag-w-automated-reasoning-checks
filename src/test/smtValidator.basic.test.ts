import { describe, it, expect } from 'vitest';
import { validateSMT } from '../rag/smtValidator';
import { ExpressionParseError } from '../shared/policySchema';
import type { PolicyFile, VerificationInput } from '../shared/policySchema';

// Z3 WASM init can take a few seconds
describe('SMT Validator - Basic', () => {
  const timeout = 30_000;

  const defTechPolicy: PolicyFile = {
    version: '1.0.0',
    description: 'DefTech Field Communications Policy',
    variables: [
      { name: 'commsMode', type: 'enum', enumValues: ['radio', 'satellite', 'landline'] },
      { name: 'isEmergency', type: 'boolean' },
      { name: 'maxResponseMinutes', type: 'number' },
      { name: 'requiresEncryption', type: 'boolean' },
    ],
    rules: [
      {
        id: 'R1',
        description: 'Emergency communications must use satellite',
        expression: "isEmergency => commsMode == 'satellite'",
        variables: ['isEmergency', 'commsMode'],
      },
      {
        id: 'R2',
        description: 'Satellite communications require encryption',
        expression: "commsMode == 'satellite' => requiresEncryption",
        variables: ['commsMode', 'requiresEncryption'],
      },
      {
        id: 'R3',
        description: 'Emergency response time must be under 15 minutes',
        expression: 'isEmergency => maxResponseMinutes <= 15',
        variables: ['isEmergency', 'maxResponseMinutes'],
      },
    ],
  };

  it('returns VALID for consistent premises and claims', async () => {
    const input: VerificationInput = {
      premises: [
        { variableName: 'isEmergency', value: true },
        { variableName: 'commsMode', value: 'satellite' },
      ],
      claims: [
        { variableName: 'requiresEncryption', value: true },
        { variableName: 'maxResponseMinutes', value: 10 },
      ],
    };

    const result = await validateSMT(input, defTechPolicy);
    expect(result.verdict).toBe('VALID');
    expect(result.confidenceScore).toBe(1.0);
    expect(result.supportingRules).toContain('R1');
    expect(result.supportingRules).toContain('R2');
    expect(result.supportingRules).toContain('R3');
    expect(result.contradictingRules).toHaveLength(0);
    expect(result.rawAssignments).toEqual(input);
  }, timeout);

  it('returns INVALID when claims contradict rules', async () => {
    const input: VerificationInput = {
      premises: [
        { variableName: 'isEmergency', value: true },
      ],
      claims: [
        { variableName: 'commsMode', value: 'radio' },
      ],
    };

    const result = await validateSMT(input, defTechPolicy);
    expect(result.verdict).toBe('INVALID');
    expect(result.confidenceScore).toBe(1.0);
    expect(result.contradictingRules.length).toBeGreaterThan(0);
    expect(result.counterexample).toBeDefined();
    expect(result.counterexample!.length).toBeGreaterThan(0);
    expect(result.supportingRules).toHaveLength(0);
  }, timeout);

  it('throws ExpressionParseError for malformed expressions', async () => {
    const badPolicy: PolicyFile = {
      version: '1.0.0',
      description: 'Bad policy',
      variables: [
        { name: 'x', type: 'number' },
      ],
      rules: [
        {
          id: 'BAD1',
          description: 'Malformed rule',
          expression: 'x >> 5',
          variables: ['x'],
        },
      ],
    };

    const input: VerificationInput = {
      premises: [{ variableName: 'x', value: 10 }],
      claims: [],
    };

    await expect(validateSMT(input, badPolicy)).rejects.toThrow(ExpressionParseError);
    try {
      await validateSMT(input, badPolicy);
    } catch (e) {
      expect((e as ExpressionParseError).ruleId).toBe('BAD1');
    }
  }, timeout);
});
