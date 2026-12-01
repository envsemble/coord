import test from 'node:test';
import assert from 'node:assert/strict';
import { nextPart, nodeFacts, workParts } from './parts.ts';
import type { Work } from '../types.ts';

const work = (id: string, more: Partial<Work> = {}) => ({ id, path: 'active/' + id, title: id, parts: [], partOf: null, ...more }) as unknown as Work;

test('a part\'s page has its work item\'s parts in order, the open one marked, and offers the next part, none after the last or one the project lacks', () => {
  const first = work('work-0005', { parts: ['work-0005-2', 'work-0005-3', 'work-0005-4'] });
  const snapshot = { work: [work('work-0005-3', { partOf: 'work-0005' }), first, work('work-0005-2', { partOf: 'work-0005' })] };
  const parts = workParts(snapshot.work[2], snapshot)!;
  assert.equal(parts.whole, first);
  assert.deepEqual(parts.parts.map(part => [part.number, part.work?.id ?? null]), [[1, 'work-0005'], [2, 'work-0005-2'], [3, 'work-0005-3'], [4, null]]);
  assert.equal(parts.open, 1);
  assert.equal(nextPart(parts)?.id, 'work-0005-3');
  // The third part's next is not in this project; the first part opens its own strip.
  assert.equal(nextPart(workParts(snapshot.work[0], snapshot)!), null);
  assert.equal(workParts(first, snapshot)?.open, 0);
  // Work of one part has no strip.
  assert.equal(workParts(work('work-0007'), { work: [work('work-0007')] }), null);
});

test('a node shows a draft nobody has started with nothing under way, and work started with its step in progress', () => {
  const steps = [{ title: 'Understand the request', status: 'doing', phase: 'planning' }, { title: 'Settle the design', status: 'todo', phase: 'planning' }];
  const draft = work('work-0006-8', { location: 'active', design: 'draft', implementation: 'not_started', state: null, statistics: null, progress: { steps } } as unknown as Partial<Work>);
  assert.deepEqual([nodeFacts(draft).counts?.doing, nodeFacts(draft).planning.doing], [0, 0]);
  const planning = { ...draft, state: { kind: 'planning', note: null, since: null } } as Work;
  assert.deepEqual([nodeFacts(planning).counts?.doing, nodeFacts(planning).planning.doing], [1, 1]);
});
