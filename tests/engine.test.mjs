import test from 'node:test';
import assert from 'node:assert/strict';
import { tryEvaluate, formatDisplay, tokenize, parse, evaluateAst } from '../js/engine.js';

const value = (expr) => {
  const r = tryEvaluate(expr);
  assert.equal(r.ok, true, `expected ${expr} to evaluate, got ${JSON.stringify(r)}`);
  return r.value;
};

const error = (expr) => {
  const r = tryEvaluate(expr);
  assert.equal(r.ok, false, `expected ${expr} to fail, got ${JSON.stringify(r)}`);
  return r;
};

test('basic arithmetic', () => {
  assert.equal(value('2+3'), 5);
  assert.equal(value('9−4'), 5);
  assert.equal(value('6×7'), 42);
  assert.equal(value('15÷3'), 5);
  assert.equal(value('10÷4'), 2.5);
  assert.equal(value('1.5×2'), 3);
  assert.equal(value('.5+.25'), 0.75);
  assert.equal(value('12+34'), 46);
});

test('operator precedence', () => {
  assert.equal(value('2+3×4'), 14);
  assert.equal(value('5+5×2'), 15);
  assert.equal(value('1+2×3−4÷2'), 5);
  assert.equal(value('10−2−3'), 5);
  assert.equal(value('100÷5÷2'), 10);
});

test('parentheses', () => {
  assert.equal(value('(2+3)×4'), 20);
  assert.equal(value('((1+2)×(3+4))'), 21);
  assert.equal(value('2×(3+(4−1))'), 12);
});

test('implicit multiplication', () => {
  assert.equal(value('2(3+4)'), 14);
  assert.equal(value('(1+2)(3+4)'), 21);
});

test('unary minus and sign toggling', () => {
  assert.equal(value('−5+2'), -3);
  assert.equal(value('−5×−3'), 15);
  assert.equal(value('5×−3'), -15);
  assert.equal(value('−(2+3)'), -5);
  assert.equal(value('12−−34'), 46);
});

test('percent behavior', () => {
  assert.equal(value('50%'), 0.5);
  assert.equal(value('200×10%'), 20);
  assert.equal(value('200+10%'), 220);
  assert.equal(value('200−10%'), 180);
  assert.equal(value('50%+50%'), 0.75); // 0.5 + 50% of 0.5
  assert.equal(value('50%%'), 0.005);
});

test('floating point artifacts are rounded', () => {
  assert.equal(value('0.1+0.2'), 0.3);
  assert.equal(tryEvaluate('0.1+0.2').raw, '0.3');
  assert.equal(value('0.3−0.1'), 0.2);
  assert.equal(value('1.1×3'), 3.3);
});

test('division by zero is a math error', () => {
  assert.equal(error('5÷0').error, "Can't divide by 0");
  assert.equal(error('5÷(2−2)').error, "Can't divide by 0");
});

test('incomplete expressions are flagged, not errors', () => {
  assert.deepEqual(tryEvaluate(''), { ok: false, incomplete: true });
  assert.deepEqual(tryEvaluate('12+'), { ok: false, incomplete: true });
  assert.deepEqual(tryEvaluate('(2+3'), { ok: false, incomplete: true });
  assert.deepEqual(tryEvaluate('('), { ok: false, incomplete: true });
  assert.deepEqual(tryEvaluate('−'), { ok: false, incomplete: true });
});

test('syntax errors', () => {
  assert.equal(error('2+×3').error, 'Unexpected operator');
  assert.equal(error(')').error, 'Unexpected closing parenthesis');
  assert.equal(error('2)').error, 'Unexpected input');
  assert.equal(error('1 2').error, 'Invalid character');
});

test('raw strings and exponent chaining', () => {
  assert.equal(tryEvaluate('1000000×1000000').raw, '1000000000000');
  const big = tryEvaluate('9999999999999×9999999999999');
  assert.equal(big.ok, true);
  // The raw result from one calculation can be fed back into the parser
  const chained = tryEvaluate(`${big.raw}+1`);
  assert.equal(chained.ok, true);
  assert.equal(chained.value, big.value + 1);
});

test('tokenizer and parser handle ASCII operators too', () => {
  const tokens = tokenize('2*3+4/2');
  assert.equal(tokens.length, 7);
  assert.equal(evaluateAst(parse(tokens)), 8);
});

test('formatDisplay groups thousands and handles edge numbers', () => {
  assert.equal(formatDisplay('1000000'), '1,000,000');
  assert.equal(formatDisplay(1234567.89), '1,234,567.89');
  assert.equal(formatDisplay(-1234.5), '-1,234.5');
  assert.equal(formatDisplay(0), '0');
  assert.equal(formatDisplay('0.5'), '0.5');
  assert.equal(formatDisplay(1e15), '1e15');
  assert.equal(formatDisplay('0.0000000001'), '1e-10');
});
