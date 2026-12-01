import test from 'node:test';
import assert from 'node:assert/strict';
import { leadPart, nodeFacts, unfoldedParts, workParts } from './parts.ts';
import type { Work } from '../types.ts';

const work = (id: string, more: Partial<Work> = {}) => ({ id, path: 'active/' + id, title: id, parts: [], partOf: null, ...more }) as unknown as Work;

test('a part\'s page has its work item\'s parts in order, the open one marked, one the project lacks by its number', () => {
  const first = work('work-0005', { parts: ['work-0005-2', 'work-0005-3', 'work-0005-4'] });
  const snapshot = { work: [work('work-0005-3', { partOf: 'work-0005' }), first, work('work-0005-2', { partOf: 'work-0005' })] };
  const parts = workParts(snapshot.work[2], snapshot)!;
  assert.equal(parts.whole, first);
  assert.deepEqual(parts.parts.map(part => [part.number, part.work?.id ?? null]), [[1, 'work-0005'], [2, 'work-0005-2'], [3, 'work-0005-3'], [4, null]]);
  assert.equal(parts.open, 1);
  assert.equal(workParts(first, snapshot)?.open, 0);
  // Work of one part has no parts.
  assert.equal(workParts(work('work-0007'), { work: [work('work-0007')] }), null);
});

test('a node shows a draft nobody has started with nothing under way, and work started with its step in progress', () => {
  const steps = [{ title: 'Understand the request', status: 'doing', phase: 'planning' }, { title: 'Settle the design', status: 'todo', phase: 'planning' }];
  const draft = work('work-0006-8', { location: 'active', design: 'draft', implementation: 'not_started', state: null, statistics: null, progress: { steps } } as unknown as Partial<Work>);
  assert.deepEqual([nodeFacts(draft).counts?.doing, nodeFacts(draft).planning.doing], [0, 0]);
  const planning = { ...draft, state: { kind: 'planning', note: null, since: null } } as Work;
  assert.deepEqual([nodeFacts(planning).counts?.doing, nodeFacts(planning).planning.doing], [1, 1]);
});

test('the status line speaks for the part that needs the person most, and the parts with steps left unfold, with the part opened', () => {
  const steps = (...statuses: string[]) => ({ progress: { steps: statuses.map((status, index) => ({ title: 'Step ' + index, status })) } });
  const first = work('work-0008', { parts: ['work-0008-2', 'work-0008-3'], design: 'accepted', implementation: 'complete', location: 'archived', state: null, ...steps('done') } as unknown as Partial<Work>);
  const second = work('work-0008-2', { partOf: 'work-0008', design: 'accepted', implementation: 'in_progress', location: 'active', state: { kind: 'waiting', note: null, since: '2026-12-01T09:00:00Z' }, ...steps('done', 'todo') } as unknown as Partial<Work>);
  const third = work('work-0008-3', { partOf: 'work-0008', design: 'accepted', implementation: 'in_progress', location: 'active', state: { kind: 'your_turn', note: 'Merge it', since: '2026-12-01T08:00:00Z' }, ...steps('done') } as unknown as Partial<Work>);
  const snapshot = { work: [first, second, third] };
  const whole = workParts(first, snapshot)!;
  // Your turn comes before waiting, though the wait is later.
  assert.equal(leadPart(whole).id, 'work-0008-3');
  // Opened as a whole: the part with a step left; opened at another part, that part too.
  assert.deepEqual([...unfoldedParts(whole)], ['work-0008-2']);
  assert.deepEqual([...unfoldedParts(workParts(third, snapshot)!)].sort(), ['work-0008-2', 'work-0008-3']);
  // With no steps left anywhere, the part the status line speaks for.
  const finished = { work: [first, { ...second, ...steps('done') } as Work, third] };
  assert.deepEqual([...unfoldedParts(workParts(first, finished)!)], ['work-0008-3']);
  // Parts under way without a state: the first that has not ended speaks, not the finished whole.
  const quiet = { work: [first, { ...second, state: null } as Work, { ...third, state: null } as Work] };
  assert.equal(leadPart(workParts(first, quiet)!).id, 'work-0008-2');
});
