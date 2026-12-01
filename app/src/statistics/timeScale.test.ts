import test from 'node:test';
import assert from 'node:assert/strict';
import { foldedScale, linearScale, workSpans } from './timeScale.ts';

const hour = 3_600_000;
const at = (hours: number) => Date.UTC(2026, 10, 21) + hours * hour;

test('idle time folds: each stretch of work as wide as its time, a break between them, the work after a long one marked with how long it was', () => {
  // Two hours of work, an hour's pause (kept), then nine days idle, an hour of work, and now an hour later.
  const stretches = [[at(0), at(1)], [at(2), at(3)], [at(3 + 9 * 24), at(4 + 9 * 24)]] as const;
  const now = at(5 + 9 * 24);
  const spans = workSpans(stretches, now);
  assert.equal(spans.length, 2);
  assert.equal(spans[1].to, now);
  const scale = foldedScale(stretches, now, time => new Date(time).toISOString().slice(5, 10));
  assert.equal(scale.breaks.length, 1);
  assert.deepEqual(scale.ticks.map(tick => tick.label), ['11-21', '11-30 · 9 days later']);
  // The work fills the chart: the nine idle days take only the break.
  assert.ok(scale.x(at(1)) > 0.15 && scale.x(at(1)) < 0.5);
  assert.ok(Math.abs(scale.x(now) - 1) < 1e-9);
  assert.ok(scale.x(at(3 + 9 * 24)) > scale.breaks[0]);
  // Time as it passed: the same nine days take most of the width.
  assert.ok(linearScale(at(0), now).x(at(3)) < 0.02);
  // Now long after the last work stands after a break of its own.
  assert.equal(workSpans([[at(0), at(1)]], at(2 * 24)).length, 2);
  assert.equal(workSpans([[at(0), at(1)]], at(1) + 30 * 60_000).length, 1);
});
