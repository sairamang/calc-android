/**
 * Pure input state machine for the calculator keypad.
 * State: { expr: string, justEvaluated: boolean }
 * expr is the canonical string shown while editing (uses × ÷ − display symbols).
 */
import { tryEvaluate } from './engine.js';

const OPS = ['+', '−', '×', '÷'];

export const initialState = () => ({ expr: '', justEvaluated: false });

const isOp = (ch) => OPS.includes(ch);
const isDigit = (ch) => ch >= '0' && ch <= '9';

function countChar(str, ch) {
  let n = 0;
  for (const c of str) if (c === ch) n += 1;
  return n;
}

/** Remove trailing binary/unary operators so a new operator can take their place. */
function stripTrailingOperators(expr) {
  let end = expr.length;
  while (end > 0 && (isOp(expr[end - 1]) || expr[end - 1] === '−')) end -= 1;
  return expr.slice(0, end);
}

function pressDigit(state, digit) {
  let { expr } = state;
  const last = expr.slice(-1);

  if (expr === '') return { expr: digit, justEvaluated: false };
  if (last === ')' || last === '%') return { expr: `${expr}×${digit}`, justEvaluated: false };
  if (expr === '0' || expr === '−0') {
    return { expr: expr.slice(0, -1) + digit, justEvaluated: false };
  }
  // Replace a lone leading zero after an operator or "(": "5+0" -> type 3 -> "5+3"
  if (/[+−×÷(]0$/.test(expr)) {
    return { expr: expr.slice(0, -1) + digit, justEvaluated: false };
  }
  return { expr: expr + digit, justEvaluated: false };
}

function pressDot(state) {
  const { expr } = state;
  const last = expr.slice(-1);
  const trailingNumber = /[0-9.]*$/.exec(expr)[0];

  if (trailingNumber.includes('.')) return state;
  if (last === ')' || last === '%') return { expr: `${expr}×0.`, justEvaluated: false };
  if (expr === '' || isOp(last) || last === '(') {
    return { expr: `${expr}0.`, justEvaluated: false };
  }
  return { expr: `${expr}.`, justEvaluated: false };
}

function pressOperator(state, op) {
  const { expr } = state;

  if (expr === '') {
    return op === '−' ? { expr: '−', justEvaluated: false } : state;
  }
  if (expr === '−') {
    return op === '−' ? state : state;
  }

  const trimmed = expr.endsWith('.') ? expr.slice(0, -1) : expr;
  const stripped = stripTrailingOperators(trimmed);
  const lastStripped = stripped.slice(-1);

  // Nothing left (e.g. "−" handled above) or expression ends with "("
  if (stripped === '' || lastStripped === '(') {
    if (op === '−') {
      const base = stripped === '' ? '' : stripped;
      if (base.endsWith('−')) return state;
      return { expr: `${base}−`, justEvaluated: false };
    }
    return state;
  }

  return { expr: `${stripped}${op}`, justEvaluated: false };
}

function pressParen(state, key) {
  const { expr } = state;
  const last = expr.slice(-1);
  const open = countChar(expr, '(');
  const close = countChar(expr, ')');

  // Explicit closing parenthesis
  if (key === ')') {
    if (open > close && (isDigit(last) || last === ')' || last === '%' || last === '.')) {
      return { expr: `${expr})`, justEvaluated: false };
    }
    return state;
  }

  if (expr === '' || isOp(last) || last === '(') {
    return { expr: `${expr}(`, justEvaluated: false };
  }
  if (open > close && (isDigit(last) || last === ')' || last === '%' || last === '.')) {
    return { expr: `${expr})`, justEvaluated: false };
  }
  if (open > close) {
    return { expr: `${expr}(`, justEvaluated: false };
  }
  // Balanced and the expression ends with a value: start multiplication
  return { expr: `${expr}×(` , justEvaluated: false };
}

function pressPercent(state) {
  const { expr } = state;
  const last = expr.slice(-1);
  if (isDigit(last) || last === ')' || last === '%') {
    return { expr: `${expr}%`, justEvaluated: false };
  }
  return state;
}

function pressSign(state) {
  const { expr } = state;

  if (expr === '') return { expr: '−', justEvaluated: false };
  if (expr === '−') return { expr: '', justEvaluated: false };

  const numberMatch = /[0-9.]+$/.exec(expr);

  if (!numberMatch) {
    const last = expr.slice(-1);
    const prev = expr.slice(-2, -1);
    if (last === '−' && (expr.length === 1 || isOp(prev) || prev === '(')) {
      return { expr: expr.slice(0, -1), justEvaluated: false };
    }
    if (isOp(last) || last === '(') {
      return { expr: `${expr}−`, justEvaluated: false };
    }
    return state;
  }

  const start = expr.length - numberMatch[0].length;
  const prev = expr[start - 1];
  const prevPrev = expr[start - 2];

  // Remove an existing unary minus directly before the number
  if (prev === '−' && (start - 1 === 0 || isOp(prevPrev) || prevPrev === '(')) {
    return {
      expr: expr.slice(0, start - 1) + expr.slice(start),
      justEvaluated: false,
    };
  }

  return {
    expr: expr.slice(0, start) + '−' + expr.slice(start),
    justEvaluated: false,
  };
}

/**
 * Apply a key press.
 * @param {{expr: string, justEvaluated: boolean}} state
 * @param {string} key digit | '.' | operator | '(' (smart paren) | '%' | '±' | 'C' | '⌫' | '='
 */
export function press(state, key) {
  let { expr, justEvaluated } = state;

  if (key === 'C') return initialState();

  if (key === '⌫') {
    return { expr: expr.slice(0, -1), justEvaluated: false };
  }

  if (key === '=') {
    if (expr === '' || justEvaluated) return state;
    const result = tryEvaluate(expr);
    if (!result.ok) return state;
    return { expr: result.raw, justEvaluated: true };
  }

  const isEditingKey =
    isDigit(key) || key === '.' || key === '(' || key === ')' || key === '%' || key === '±' || isOp(key);

  if (!isEditingKey) return state;

  if (justEvaluated) {
    if (isDigit(key) || key === '.' || key === '(') {
      // Start a fresh calculation after seeing a result
      expr = '';
      justEvaluated = false;
    } else {
      // Continue calculating from the result (operator, %, ±)
      justEvaluated = false;
    }
  }

  if (expr.length >= 240 && key !== 'C' && key !== '⌫') return state;

  const nextState = { expr, justEvaluated };
  if (isDigit(key)) return pressDigit(nextState, key);
  if (key === '.') return pressDot(nextState);
  if (isOp(key)) return pressOperator(nextState, key);
  if (key === '(') return pressParen(nextState, '(');
  if (key === ')') return pressParen(nextState, ')');
  if (key === '%') return pressPercent(nextState);
  if (key === '±') return pressSign(nextState);
  return state;
}
