import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, press } from '../js/input.js';
import { tryEvaluate } from '../js/engine.js';

/** Feed a string of key tokens separated by spaces into press(). */
function typeKeys(state, keys) {
  return keys.split(' ').reduce((s, key) => press(s, key), state);
}

const typed = (keys) => press(initialState(), keys).expr;
const seq = (keys) => typeKeys(initialState(), keys);

test('typing digits and decimal points', () => {
  assert.equal(seq('1 2 3').expr, '123');
  assert.equal(seq('0 5').expr, '5');
  assert.equal(seq('1 . 5').expr, '1.5');
  assert.equal(seq('. 5').expr, '0.5');
  assert.equal(seq('1 . 2 . 3').expr, '1.23');
  assert.equal(seq('5 + 0 3').expr, '5+3');
});

test('operators replace each other instead of stacking', () => {
  assert.equal(seq('5 + × 2').expr, '5×2');
  assert.equal(seq('5 + − 2').expr, '5−2');
  assert.equal(typed('+'), '');
  assert.equal(typed('−'), '−');
  assert.equal(seq('− +').expr, '−');
  assert.equal(seq('5 . + 2').expr, '5+2');
});

test('operator after closing paren or percent', () => {
  assert.equal(seq('( 2 + 3 ) × 4').expr, '(2+3)×4');
  assert.equal(seq('5 0 % + 1').expr, '50%+1');
});

test('smart parentheses', () => {
  assert.equal(seq('( 2 + 3 )').expr, '(2+3)');
  assert.equal(seq('2 + ( 3 × 4 )').expr, '2+(3×4)');
  assert.equal(seq('2 ( 3 + 4 )').expr, '2×(3+4)');
  assert.equal(seq('( 2 + ( 3 ) )').expr, '(2+(3))');
  // Typing "(" after a completed group multiplies
  assert.equal(seq('( 2 + 3 ) ( 4 )').expr, '(2+3)×(4)');
});

test('percent only attaches to values', () => {
  assert.equal(seq('5 0 %').expr, '50%');
  assert.equal(seq('5 + % 0').expr, '5+0');
  assert.equal(seq('5 % %').expr, '5%%');
});

test('sign toggle on trailing numbers and unary positions', () => {
  assert.equal(typed('±'), '−');
  assert.equal(seq('5 ±').expr, '−5');
  assert.equal(seq('5 ± ±').expr, '5');
  assert.equal(seq('1 2 + 3 4 ±').expr, '12+−34');
  assert.equal(seq('1 2 + 3 4 ± ±').expr, '12+34');
  assert.equal(seq('5 × ± 3').expr, '5×−3');
  assert.equal(seq('5 + ± 3').expr, '5+−3');
  assert.equal(seq('5 ± + 2').expr, '−5+2');
});

test('backspace and clear', () => {
  assert.equal(seq('1 2 3 ⌫').expr, '12');
  assert.equal(seq('1 2 3 ⌫ ⌫ ⌫ ⌫').expr, '');
  assert.equal(seq('1 2 + 3 C').expr, '');
});

test('equals evaluates and stores the raw result', () => {
  const s = seq('2 + 3 × 4 =');
  assert.deepEqual(s, { expr: '14', justEvaluated: true });
  // Invalid or incomplete expressions do not change state
  assert.deepEqual(seq('2 + ='), { expr: '2+', justEvaluated: false });
  assert.deepEqual(seq('5 ÷ 0 ='), { expr: '5÷0', justEvaluated: false });
});

test('chaining from a result', () => {
  // Operator continues from the result
  const chained = seq('2 + 3 = × 4 =');
  assert.deepEqual(chained, { expr: '20', justEvaluated: true });

  // Digit starts a fresh calculation
  assert.deepEqual(seq('2 + 3 = 7'), { expr: '7', justEvaluated: false });

  // Dot starts a fresh decimal
  assert.deepEqual(seq('2 + 3 = . 5'), { expr: '0.5', justEvaluated: false });

  // Percent applies to the result
  assert.deepEqual(seq('5 0 = %'), { expr: '50%', justEvaluated: false });

  // Backspace edits the result
  assert.deepEqual(seq('1 2 3 = ⌫'), { expr: '12', justEvaluated: false });

  // Repeated equals is a no-op
  assert.deepEqual(seq('2 + 3 = ='), { expr: '5', justEvaluated: true });
});

test('pressing equals on empty expression does nothing', () => {
  assert.deepEqual(press(initialState(), '='), { expr: '', justEvaluated: false });
});

test('full expression end-to-end with engine', () => {
  const s = seq('2 ( 3 + 4 ) + 1 0 % =');
  assert.equal(s.justEvaluated, true);
  assert.equal(Number(s.expr), 15.4); // 2×(3+4) + 10% = 14 + 1.4
});

test('expression length is capped', () => {
  let s = initialState();
  for (let i = 0; i < 400; i += 1) s = press(s, '9');
  assert.equal(s.expr.length, 240);
});

test('preview stays in sync with typed expressions', () => {
  assert.equal(tryEvaluate('12+3').raw, '15');
  assert.equal(tryEvaluate('12+').incomplete, true);
  assert.equal(seq('5 × ± 3 =').expr, '-15');
});
