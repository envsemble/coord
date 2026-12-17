// The hero's field: what dropping into it and pointing at it do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createField, drop, fieldSize, paint, step, stepsPerSecond } from './field.ts';

const middle = fieldSize / 2;
const cellAt = (column: number, row: number) => row * fieldSize + column;
/** The tallest crest along a line out from the middle, and how far out it is. */
function crest(ripple: Float32Array) {
  let far = 0;
  for (let out = 1; out < middle - 1; out++) if (ripple[cellAt(middle + out, middle)]! > ripple[cellAt(middle + far, middle)]!) far = out;
  return { far, height: ripple[cellAt(middle + far, middle)]! };
}

test('a drop sends a ring outward, lit as work, and the field settles back to rest', () => {
  const field = createField();
  drop(field, middle + 0.5, middle + 0.5);
  for (let steps = 0; steps < stepsPerSecond / 2; steps++) step(field, null);
  const early = crest(field.ripple);
  for (let steps = 0; steps < stepsPerSecond / 2; steps++) step(field, null);
  const later = crest(field.ripple);
  assert.ok(early.far > 3 && later.far > early.far + 3, `the crest moves out: ${early.far} cells, then ${later.far}`);
  assert.ok(later.height < early.height, 'and fades as it spreads');
  // The columns on the crest are lit as work (the second byte), those it has left behind are not, and none as the visitor's turn.
  paint(field, 0);
  assert.ok(field.pixels[cellAt(middle + later.far, middle) * 4 + 1]! > 60);
  assert.equal(field.pixels[cellAt(middle, middle) * 4 + 1], 0);
  assert.equal(field.pixels[cellAt(middle + later.far, middle) * 4 + 2], 0);
  for (let steps = 0; steps < stepsPerSecond * 12; steps++) step(field, null);
  assert.ok(field.ripple.every(height => Math.abs(height) < 0.01), 'at rest again');
});

test('the columns under the pointer rise into a hill lit as the visitor\'s turn, which falls when the pointer leaves', () => {
  const field = createField(), pointer = { x: middle + 0.5, y: middle + 0.5 }, under = cellAt(middle, middle), away = cellAt(middle + 20, middle);
  for (let steps = 0; steps < stepsPerSecond; steps++) step(field, pointer);
  assert.ok(field.raised[under]! > 1.5, 'a hill under the pointer');
  assert.ok(field.raised[under]! > 4 * field.raised[cellAt(middle + 4, middle)]!, 'which is steep');
  assert.ok(Math.abs(field.raised[away]!) < 0.05, 'and the plain away from it is level');
  paint(field, 0);
  assert.ok(field.pixels[under * 4 + 2]! > 200, 'lit as the visitor\'s turn (the third byte)');
  assert.equal(field.pixels[under * 4 + 1], 0, 'not as work');
  assert.equal(field.pixels[away * 4 + 2], 0);
  for (let steps = 0; steps < stepsPerSecond * 12; steps++) step(field, null);
  assert.ok(field.raised.every(height => Math.abs(height) < 0.01), 'level again');
});
