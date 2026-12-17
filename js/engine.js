/**
 * Pure calculator engine: tokenizer, recursive-descent parser, evaluator, formatter.
 * No DOM or platform dependencies, so it can be unit-tested on Node or reused anywhere.
 */

export class CalcError extends Error {
  /** @param {string} message @param {'incomplete'|'syntax'|'math'} code */
  constructor(message, code) {
    super(message);
    this.name = 'CalcError';
    this.code = code;
  }
}

const MAX_EXPRESSION_LENGTH = 240;

/** Normalize display symbols to internal ASCII operators. */
function normalize(expression) {
  return expression
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .trim();
}

/**
 * @typedef {{ type: 'num', value: number }
 *   | { type: 'op', value: '+'|'-'|'*'|'/' }
 *   | { type: 'lparen' } | { type: 'rparen' } | { type: 'percent' }} Token
 */

/** @returns {Token[]} */
export function tokenize(expression) {
  const src = normalize(expression);
  /** @type {Token[]} */
  const tokens = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (!match) throw new CalcError('Invalid number', 'syntax');
      const value = Number(match[0]);
      if (!Number.isFinite(value)) throw new CalcError('Invalid number', 'syntax');
      tokens.push({ type: 'num', value });
      i += match[0].length;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: /** @type {any} */ (ch) });
    } else if (ch === '(') {
      tokens.push({ type: 'lparen' });
    } else if (ch === ')') {
      tokens.push({ type: 'rparen' });
    } else if (ch === '%') {
      tokens.push({ type: 'percent' });
    } else {
      throw new CalcError('Invalid character', 'syntax');
    }
    i += 1;
  }

  return tokens;
}

/* ---------------------------------- AST ---------------------------------- */

const num = (value) => ({ type: 'num', value });
const binary = (op, left, right) => ({ type: 'binary', op, left, right });
const unary = (op, expr) => ({ type: 'unary', op, expr });
const percent = (expr) => ({ type: 'percent', expr });

/**
 * Parse tokens into an AST.
 * Grammar:
 *   expr    := term (('+' | '-') term)*
 *   term    := unary (('*' | '/') unary | '(' expr ')')*   // implicit multiplication
 *   unary   := ('+' | '-') unary | postfix
 *   postfix := primary '%'*
 *   primary := NUMBER | '(' expr ')'
 */
export function parse(tokens) {
  let pos = 0;

  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpression() {
    let node = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = next().value;
      const right = parseTerm();
      node = binary(op, node, right);
    }
    return node;
  }

  function parseTerm() {
    let node = parseUnary();
    for (;;) {
      const tok = peek();
      if (!tok) break;

      if (tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        next();
        node = binary(tok.value, node, parseUnary());
        continue;
      }
      // Implicit multiplication: "2(3+4)" or "(1+2)(3+4)"
      if (tok.type === 'lparen') {
        node = binary('*', node, parseUnary());
        continue;
      }
      break;
    }
    return node;
  }

  function parseUnary() {
    const tok = peek();
    if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      next();
      return unary(tok.value, parseUnary());
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let node = parsePrimary();
    while (peek() && peek().type === 'percent') {
      next();
      node = percent(node);
    }
    return node;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new CalcError('Incomplete expression', 'incomplete');

    if (tok.type === 'num') {
      next();
      return num(tok.value);
    }

    if (tok.type === 'lparen') {
      next();
      const inner = parseExpression();
      const closing = peek();
      if (!closing) throw new CalcError('Incomplete expression', 'incomplete');
      if (closing.type !== 'rparen') throw new CalcError('Missing closing parenthesis', 'syntax');
      next();
      return inner;
    }

    if (tok.type === 'rparen') throw new CalcError('Unexpected closing parenthesis', 'syntax');
    if (tok.type === 'percent') throw new CalcError('Unexpected percent sign', 'syntax');
    if (tok.type === 'op') throw new CalcError('Unexpected operator', 'syntax');
    throw new CalcError('Incomplete expression', 'incomplete');
  }

  const ast = parseExpression();
  if (pos < tokens.length) {
    throw new CalcError('Unexpected input', 'syntax');
  }
  return ast;
}

/* ------------------------------- Evaluation ------------------------------ */

/**
 * Evaluate an AST. Percent signs behave contextually:
 *   - standalone / multiplicative: 50% -> 0.5
 *   - additive: 200 + 10% -> 220, 200 - 10% -> 180
 */
export function evaluateAst(node) {
  switch (node.type) {
    case 'num':
      return node.value;
    case 'unary': {
      const value = evaluateAst(node.expr);
      return node.op === '-' ? -value : value;
    }
    case 'percent':
      return evaluateAst(node.expr) / 100;
    case 'binary': {
      const left = evaluateAst(node.left);

      // Contextual percent for addition and subtraction: A +/- B% = A +/- A*B/100
      if (node.op === '+' || node.op === '-') {
        let right;
        if (node.right.type === 'percent') {
          right = (left * evaluateAst(node.right.expr)) / 100;
        } else {
          right = evaluateAst(node.right);
        }
        return node.op === '+' ? left + right : left - right;
      }

      const right = evaluateAst(node.right);
      if (node.op === '*') return left * right;
      if (node.op === '/') {
        if (right === 0) throw new CalcError("Can't divide by 0", 'math');
        return left / right;
      }
      throw new CalcError('Unknown operator', 'syntax');
    }
    default:
      throw new CalcError('Unknown expression', 'syntax');
  }
}

/* ------------------------------- Formatting ------------------------------ */

/** Round to 12 significant digits to hide binary floating-point artifacts. */
function roundValue(value) {
  if (!Number.isFinite(value)) throw new CalcError('Result is too large', 'math');
  const rounded = Number(value.toPrecision(12));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function rawString(value) {
  return roundValue(value).toString();
}

/**
 * Human-friendly display formatting: thousands separators, exponent for huge/tiny values.
 * @param {string|number} input raw number string or number
 */
export function formatDisplay(input) {
  const value = typeof input === 'string' ? Number(input) : input;
  if (!Number.isFinite(value)) return String(input);
  if (value === 0) return '0';

  const abs = Math.abs(value);
  if (abs >= 1e12 || abs < 1e-9) {
    return roundValue(value)
      .toExponential(6)
      .replace(/\.?0+e/, 'e')
      .replace('e+', 'e');
  }

  const rounded = roundValue(value);
  const [intPart, decPart] = Math.abs(rounded).toString().split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = rounded < 0 ? '-' : '';
  return decPart ? `${sign}${grouped}.${decPart}` : `${sign}${grouped}`;
}

/**
 * Try evaluating an expression, describing failures for live preview.
 * @param {string} expression
 * @returns {{ ok: true, value: number, raw: string }
 *   | { ok: false, incomplete: true }
 *   | { ok: false, error: string }}
 */
export function tryEvaluate(expression) {
  if (!expression || !expression.trim()) return { ok: false, incomplete: true };
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    return { ok: false, error: 'Expression is too long' };
  }
  try {
    const tokens = tokenize(expression);
    const ast = parse(tokens);
    const value = evaluateAst(ast);
    const rounded = roundValue(value);
    return { ok: true, value: rounded, raw: rawString(rounded) };
  } catch (err) {
    if (err instanceof CalcError) {
      if (err.code === 'incomplete') return { ok: false, incomplete: true };
      return { ok: false, error: err.message };
    }
    return { ok: false, error: 'Error' };
  }
}

export { MAX_EXPRESSION_LENGTH };
