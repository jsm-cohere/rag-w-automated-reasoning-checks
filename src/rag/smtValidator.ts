// Polyfill `global` for browser environments — z3-solver WASM expects it
if (typeof globalThis !== 'undefined' && typeof (globalThis as Record<string, unknown>).global === 'undefined') {
  (globalThis as Record<string, unknown>).global = globalThis;
}

// In the browser, z3-solver requires z3-built.js to be loaded first,
// which sets global.initZ3. We dynamically load it before calling init().
async function loadZ3Browser() {
  // Check if initZ3 is already available
  if ((globalThis as Record<string, unknown>).initZ3) {
    const { init } = await import('z3-solver');
    return init();
  }

  // Dynamically load the z3-built.js script from public/
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/z3-built.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load z3-built.js'));
    document.head.appendChild(script);
  });

  const { init } = await import('z3-solver');
  return init();
}

import type {
  PolicyFile,
  VerificationInput,
  SMTResult,
  Variable,
} from '../shared/policySchema';
import { ExpressionParseError } from '../shared/policySchema';

// ─── Token types for the expression parser ───────────────────────────────────

type TokenType =
  | 'NUMBER'
  | 'BOOLEAN'
  | 'STRING'
  | 'IDENT'
  | 'AND'
  | 'OR'
  | 'NOT'
  | 'IMPLIES'
  | 'EQ'
  | 'NEQ'
  | 'GTE'
  | 'LTE'
  | 'GT'
  | 'LT'
  | 'LPAREN'
  | 'RPAREN'
  | 'EOF';

interface Token {
  type: TokenType;
  value: string;
  position: number;
}

// ─── Tokenizer ───────────────────────────────────────────────────────────────

function tokenize(expression: string, ruleId: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expression.length) {
    // Skip whitespace
    if (/\s/.test(expression[i])) {
      i++;
      continue;
    }

    const pos = i;

    // Two-character operators
    if (i + 1 < expression.length) {
      const two = expression.slice(i, i + 2);
      if (two === '&&') { tokens.push({ type: 'AND', value: '&&', position: pos }); i += 2; continue; }
      if (two === '||') { tokens.push({ type: 'OR', value: '||', position: pos }); i += 2; continue; }
      if (two === '=>') { tokens.push({ type: 'IMPLIES', value: '=>', position: pos }); i += 2; continue; }
      if (two === '==') { tokens.push({ type: 'EQ', value: '==', position: pos }); i += 2; continue; }
      if (two === '!=') { tokens.push({ type: 'NEQ', value: '!=', position: pos }); i += 2; continue; }
      if (two === '>=') { tokens.push({ type: 'GTE', value: '>=', position: pos }); i += 2; continue; }
      if (two === '<=') { tokens.push({ type: 'LTE', value: '<=', position: pos }); i += 2; continue; }
    }

    // Single-character operators
    if (expression[i] === '>') { tokens.push({ type: 'GT', value: '>', position: pos }); i++; continue; }
    if (expression[i] === '<') { tokens.push({ type: 'LT', value: '<', position: pos }); i++; continue; }
    if (expression[i] === '!') { tokens.push({ type: 'NOT', value: '!', position: pos }); i++; continue; }
    if (expression[i] === '(') { tokens.push({ type: 'LPAREN', value: '(', position: pos }); i++; continue; }
    if (expression[i] === ')') { tokens.push({ type: 'RPAREN', value: ')', position: pos }); i++; continue; }

    // Quoted string literals (single quotes)
    if (expression[i] === "'") {
      i++;
      let str = '';
      while (i < expression.length && expression[i] !== "'") {
        str += expression[i];
        i++;
      }
      if (i >= expression.length) {
        throw new ExpressionParseError(ruleId, expression, pos, 'closing quote');
      }
      i++; // skip closing quote
      tokens.push({ type: 'STRING', value: str, position: pos });
      continue;
    }

    // Numbers (integers)
    if (/\d/.test(expression[i]) || (expression[i] === '-' && i + 1 < expression.length && /\d/.test(expression[i + 1]))) {
      let num = '';
      if (expression[i] === '-') { num += '-'; i++; }
      while (i < expression.length && /\d/.test(expression[i])) {
        num += expression[i];
        i++;
      }
      tokens.push({ type: 'NUMBER', value: num, position: pos });
      continue;
    }

    // Identifiers and boolean literals
    if (/[a-zA-Z_]/.test(expression[i])) {
      let ident = '';
      while (i < expression.length && /[a-zA-Z0-9_]/.test(expression[i])) {
        ident += expression[i];
        i++;
      }
      if (ident === 'true' || ident === 'false') {
        tokens.push({ type: 'BOOLEAN', value: ident, position: pos });
      } else {
        tokens.push({ type: 'IDENT', value: ident, position: pos });
      }
      continue;
    }

    throw new ExpressionParseError(ruleId, expression, pos, `valid character, got '${expression[i]}'`);
  }

  tokens.push({ type: 'EOF', value: '', position: expression.length });
  return tokens;
}

// ─── Recursive-descent expression parser ─────────────────────────────────────
//
// Operator precedence (lowest to highest):
//   =>  (implication)
//   ||  (logical or)
//   &&  (logical and)
//   ==, !=, >, <, >=, <=  (comparisons)
//   !   (logical not, unary prefix)
//   atoms: literals, identifiers, parenthesized expressions

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Z3Context = any;

interface ParserState {
  tokens: Token[];
  pos: number;
  ruleId: string;
  expression: string;
  z3: Z3Context;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  varMap: Map<string, any>;
  variableDefs: Map<string, Variable>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  enumMappings: Map<string, Map<string, any>>;
}

function peek(state: ParserState): Token {
  return state.tokens[state.pos];
}

function advance(state: ParserState): Token {
  const token = state.tokens[state.pos];
  state.pos++;
  return token;
}

function expect(state: ParserState, type: TokenType): Token {
  const token = peek(state);
  if (token.type !== type) {
    throw new ExpressionParseError(
      state.ruleId,
      state.expression,
      token.position,
      `'${type}', got '${token.value || token.type}'`
    );
  }
  return advance(state);
}

// Implication (lowest precedence, right-associative)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseImplication(state: ParserState): any {
  let left = parseOr(state);
  if (peek(state).type === 'IMPLIES') {
    advance(state);
    const right = parseImplication(state); // right-associative
    left = state.z3.Implies(left, right);
  }
  return left;
}

// Logical OR
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseOr(state: ParserState): any {
  let left = parseAnd(state);
  while (peek(state).type === 'OR') {
    advance(state);
    const right = parseAnd(state);
    left = state.z3.Or(left, right);
  }
  return left;
}

// Logical AND
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseAnd(state: ParserState): any {
  let left = parseComparison(state);
  while (peek(state).type === 'AND') {
    advance(state);
    const right = parseComparison(state);
    left = state.z3.And(left, right);
  }
  return left;
}

// Comparisons: ==, !=, >, <, >=, <=
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseComparison(state: ParserState): any {
  let left = parseUnary(state);
  const token = peek(state);
  if (['EQ', 'NEQ', 'GT', 'LT', 'GTE', 'LTE'].includes(token.type)) {
    advance(state);
    const right = parseUnary(state);
    switch (token.type) {
      case 'EQ': return state.z3.Eq(left, right);
      case 'NEQ': return state.z3.Not(state.z3.Eq(left, right));
      case 'GT': return state.z3.GT(left, right);
      case 'LT': return state.z3.LT(left, right);
      case 'GTE': return state.z3.GE(left, right);
      case 'LTE': return state.z3.LE(left, right);
    }
  }
  return left;
}

// Unary NOT
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseUnary(state: ParserState): any {
  if (peek(state).type === 'NOT') {
    advance(state);
    const operand = parseUnary(state);
    return state.z3.Not(operand);
  }
  return parseAtom(state);
}

// Atoms: literals, identifiers, parenthesized expressions
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseAtom(state: ParserState): any {
  const token = peek(state);

  // Parenthesized expression
  if (token.type === 'LPAREN') {
    advance(state);
    const expr = parseImplication(state);
    expect(state, 'RPAREN');
    return expr;
  }

  // Boolean literal
  if (token.type === 'BOOLEAN') {
    advance(state);
    return token.value === 'true' ? state.z3.from(true) : state.z3.from(false);
  }

  // Number literal
  if (token.type === 'NUMBER') {
    advance(state);
    return state.z3.from(BigInt(token.value));
  }

  // String literal (enum value) — map to integer
  if (token.type === 'STRING') {
    advance(state);
    // We need to find which enum variable this string belongs to.
    // This is context-dependent; we return the integer mapping.
    // The caller (comparison) will handle type coercion.
    for (const [_varName, mapping] of state.enumMappings) {
      const intVal = mapping.get(token.value);
      if (intVal !== undefined) {
        return intVal;
      }
    }
    // If not found in any enum, throw
    throw new ExpressionParseError(
      state.ruleId,
      state.expression,
      token.position,
      `known enum value, got '${token.value}'`
    );
  }

  // Identifier (variable reference)
  if (token.type === 'IDENT') {
    advance(state);
    const z3Var = state.varMap.get(token.value);
    if (z3Var === undefined) {
      throw new ExpressionParseError(
        state.ruleId,
        state.expression,
        token.position,
        `known variable name, got '${token.value}'`
      );
    }
    return z3Var;
  }

  throw new ExpressionParseError(
    state.ruleId,
    state.expression,
    token.position,
    `expression, got '${token.value || token.type}'`
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseExpression(expression: string, ruleId: string, z3: Z3Context, varMap: Map<string, any>, variableDefs: Map<string, Variable>, enumMappings: Map<string, Map<string, any>>): any {
  const tokens = tokenize(expression, ruleId);
  const state: ParserState = {
    tokens,
    pos: 0,
    ruleId,
    expression,
    z3,
    varMap,
    variableDefs,
    enumMappings,
  };

  const result = parseImplication(state);

  // Ensure we consumed all tokens
  if (peek(state).type !== 'EOF') {
    const remaining = peek(state);
    throw new ExpressionParseError(
      ruleId,
      expression,
      remaining.position,
      `end of expression, got '${remaining.value || remaining.type}'`
    );
  }

  return result;
}

// ─── SMT Validator ───────────────────────────────────────────────────────────

/**
 * Resolves an assignment value to a Z3 expression based on the variable's type.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function valueToZ3(z3: Z3Context, variable: Variable, value: string | number | boolean, enumMappings: Map<string, Map<string, any>>): any {
  switch (variable.type) {
    case 'boolean':
      return z3.from(Boolean(value));
    case 'number':
      return z3.from(BigInt(Number(value)));
    case 'enum':
    case 'string': {
      const mapping = enumMappings.get(variable.name);
      if (mapping) {
        const intVal = mapping.get(String(value));
        if (intVal !== undefined) return intVal;
      }
      // For string types without enum mapping, use integer hash
      return z3.from(BigInt(0));
    }
  }
}

/**
 * Deterministic formal verification using Z3.
 * No LLM calls. Identical inputs always produce identical outputs.
 */
export async function validateSMT(
  input: VerificationInput,
  policy: PolicyFile
): Promise<SMTResult> {
  const { Context } = await loadZ3Browser();
  const z3 = Context('main');

  const solver = new z3.Solver();

  // Build variable definitions map
  const variableDefs = new Map<string, Variable>();
  for (const v of policy.variables) {
    variableDefs.set(v.name, v);
  }

  // Declare Z3 variables and build enum mappings
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const varMap = new Map<string, any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const enumMappings = new Map<string, Map<string, any>>();

  for (const variable of policy.variables) {
    switch (variable.type) {
      case 'boolean':
        varMap.set(variable.name, z3.Bool.const(variable.name));
        break;
      case 'number':
        varMap.set(variable.name, z3.Int.const(variable.name));
        break;
      case 'enum':
      case 'string': {
        varMap.set(variable.name, z3.Int.const(variable.name));
        // Build enum-to-integer mapping
        if (variable.enumValues) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mapping = new Map<string, any>();
          variable.enumValues.forEach((val, idx) => {
            mapping.set(val, z3.from(BigInt(idx)));
          });
          enumMappings.set(variable.name, mapping);

          // Constrain enum variable to valid range
          const z3Var = varMap.get(variable.name);
          solver.add(z3.GE(z3Var, z3.from(BigInt(0))));
          solver.add(z3.LT(z3Var, z3.from(BigInt(variable.enumValues.length))));
        }
        break;
      }
    }
  }

  // Collect the set of variable names that have assignments
  const assignedVars = new Set<string>();
  for (const p of input.premises) assignedVars.add(p.variableName);
  for (const c of input.claims) assignedVars.add(c.variableName);

  // Build base constraints: premises + claims
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const baseConstraints: any[] = [];

  for (const premise of input.premises) {
    const z3Var = varMap.get(premise.variableName);
    const variable = variableDefs.get(premise.variableName);
    if (z3Var && variable) {
      baseConstraints.push(z3.Eq(z3Var, valueToZ3(z3, variable, premise.value, enumMappings)));
    }
  }

  for (const claim of input.claims) {
    const z3Var = varMap.get(claim.variableName);
    const variable = variableDefs.get(claim.variableName);
    if (z3Var && variable) {
      baseConstraints.push(z3.Eq(z3Var, valueToZ3(z3, variable, claim.value, enumMappings)));
    }
  }

  // Check each rule individually against the base constraints
  const supportingRules: string[] = [];
  const contradictingRules: string[] = [];
  const counterexampleParts: string[] = [];

  for (const rule of policy.rules) {
    // Skip rules whose variables have no assignments
    const ruleVarsAssigned = rule.variables.some((v) => assignedVars.has(v));
    if (!ruleVarsAssigned) continue;

    const ruleSolver = new z3.Solver();
    for (const c of baseConstraints) ruleSolver.add(c);

    // Add enum range constraints
    for (const variable of policy.variables) {
      if ((variable.type === 'enum' || variable.type === 'string') && variable.enumValues) {
        const z3Var = varMap.get(variable.name);
        if (z3Var) {
          ruleSolver.add(z3.GE(z3Var, z3.from(BigInt(0))));
          ruleSolver.add(z3.LT(z3Var, z3.from(BigInt(variable.enumValues.length))));
        }
      }
    }

    const z3Expr = parseExpression(rule.expression, rule.id, z3, varMap, variableDefs, enumMappings);
    ruleSolver.add(z3Expr);

    const ruleResult = await ruleSolver.check();
    if (ruleResult === 'sat') {
      supportingRules.push(rule.id);
    } else {
      contradictingRules.push(rule.id);
      counterexampleParts.push(`${rule.id}: ${rule.description}`);
    }
  }

  if (contradictingRules.length === 0) {
    return {
      verdict: 'VALID',
      confidenceScore: 1.0,
      supportingRules,
      contradictingRules: [],
      rawAssignments: input,
    };
  } else {
    return {
      verdict: 'INVALID',
      confidenceScore: 1.0,
      supportingRules,
      contradictingRules,
      counterexample: counterexampleParts.join('\n'),
      rawAssignments: input,
    };
  }
}
