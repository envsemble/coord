import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSeen, readSeen, type SeenRecord } from '../../shared/seen.ts';
import { doneDigests, fileMark, filesPatch, finishedSteps, openedPatch, prunePatch, restorePatches, readDone, readSections, roadmapNew, sectionChanges, sendable, startPatch, workMark, type SeenSubject } from './marks.ts';
import { seenPatch } from '../../shared/validate.ts';
import { sectionDigests } from './sections.ts';
import type { HeadingNode } from '../reader/headings.ts';

const open = (id: string, turn: SeenSubject['turn'] = null): SeenSubject => ({ id, closed: false, turn });
const start = '2026-11-20T10:00:00.000Z';

test('what was there when the app began remembering counts as seen; work that appears later is new until opened, and updated when it turns your turn', () => {
  const before = [open('work-0001'), open('work-0002', { kind: 'your_turn', since: '2026-11-19T09:00:00.000Z' }), { id: 'work-0003', closed: true, turn: null }];
  assert.equal(workMark(null, before[0]), null, 'nothing is new while nothing is remembered');
  const record = mergeSeen(null, { start: startPatch(start, before) });
  assert.deepEqual(before.map(work => workMark(record, work)), [null, null, null], 'the first run marks nothing');
  assert.equal(workMark(record, open('work-0003')), null, 'work closed then and opened again was there: not new');
  assert.equal(workMark(record, open('work-0004')), 'new', 'work that appeared since');
  assert.equal(workMark(record, open('work-0001', { kind: 'your_turn', since: '2026-11-25T09:00:00.000Z' })), 'turn', 'turned your turn after it was last opened');
  assert.equal(workMark(record, { id: 'work-0004', closed: true, turn: null }), null, 'closed work is never marked');
  const opened = mergeSeen(record, { work: { 'work-0004': openedPatch(record, 'work-0004', '2026-11-26T09:00:00.000Z'), 'work-0001': { opened: '2026-11-26T09:00:00.000Z' } } });
  assert.equal(workMark(opened, open('work-0004')), null, 'opening its plan clears it');
  assert.equal(workMark(opened, open('work-0001', { kind: 'your_turn', since: '2026-11-25T09:00:00.000Z' })), null);
  const marked = '2026-11-26T09:00:00.000Z';
  assert.deepEqual(restorePatches(record, opened, ['work-0004', 'work-0001'], marked).reduce(mergeSeen, opened), record, 'taking work as seen is undone: new and updated again');
  const since = mergeSeen(opened, { work: { 'work-0001': { opened: '2026-11-26T09:00:05.000Z' } } });
  const undone = restorePatches(record, since, ['work-0004', 'work-0001'], marked).reduce(mergeSeen, since);
  assert.deepEqual([workMark(undone, open('work-0004')), undone.work['work-0001']], ['new', since.work['work-0001']], 'all but a plan opened in the meantime, which stays seen');
  assert.equal(mergeSeen(opened, { start: startPatch('2026-12-01T00:00:00.000Z', []) }).since, start, 'a start never replaces a record');
  assert.equal(mergeSeen({ since: '', work: {}, roadmap: null }, { start: startPatch(start, []) }).since, start, 'but begins one a change without its start left unbegun');
  // Forgetting work closed or gone from the project.
  const now = Date.parse('2026-11-26T10:00:00.000Z');
  const read = mergeSeen(opened, { work: { 'work-0002': { sections: { why: 'a' }, done: [] } } });
  const closing = prunePatch(read, { open: new Set(['work-0001', 'work-0004']), closed: new Set(['work-0002', 'work-0003']) }, now);
  assert.deepEqual(closing, { closed: ['work-0002'] }, 'closed work keeps only when it was opened');
  const trimmed = mergeSeen(read, closing!);
  assert.deepEqual(trimmed.work['work-0002'], { opened: start });
  assert.equal(prunePatch(trimmed, { open: new Set(['work-0001', 'work-0004']), closed: new Set(['work-0002', 'work-0003']) }, now), null, 'and is trimmed once');
  assert.equal(workMark(trimmed, open('work-0002')), null, 'so it is not new when it opens again');
  assert.deepEqual(readSeen(JSON.stringify({ ...trimmed, work: { ...trimmed.work, 'work-0009': { opened: 5 } } })), trimmed, 'a damaged entry is dropped as the record is read');
  assert.equal(prunePatch(opened, { open: new Set(['work-0001', 'work-0002']), closed: new Set() }, now), null, 'work opened lately and not listed yet is kept');
  assert.deepEqual(prunePatch(opened, { open: new Set(['work-0001', 'work-0004']), closed: new Set() }, Date.parse('2026-12-20T10:00:00.000Z')), { work: { 'work-0002': null, 'work-0003': null } }, 'work long gone is forgotten');
});

test('slates and diagrams are new until opened, a diagram updated when its revision changed; what old work had counts as seen when its plan first shows', () => {
  let record: SeenRecord = mergeSeen(null, { start: startPatch(start, [open('work-0001')]) });
  const old = open('work-0001');
  const all = { 'slates/picker': '', 'slates/rates': '', 'diagrams/a.puml': 'r1' };
  assert.equal(fileMark(record, old, 'slates/picker'), null, 'unknown until the plan shows them');
  record = mergeSeen(record, { work: { 'work-0001': filesPatch(record, 'work-0001', all, null)! } });
  assert.equal(filesPatch(record, 'work-0001', all, null), null, 'taken once');
  assert.deepEqual([fileMark(record, old, 'slates/picker'), fileMark(record, old, 'diagrams/a.puml', 'r1')], [null, null]);
  assert.equal(fileMark(record, old, 'slates/new'), 'new');
  assert.equal(fileMark(record, old, 'diagrams/a.puml', 'r2'), 'updated');
  record = mergeSeen(record, { work: { 'work-0001': filesPatch(record, 'work-0001', all, { path: 'diagrams/a.puml', revision: 'r2' })! } });
  assert.equal(fileMark(record, old, 'diagrams/a.puml', 'r2'), null, 'opened at its new revision');
  assert.equal(fileMark(record, old, 'slates/rates'), null, 'opening one keeps the others');
  // Work that appeared since: everything of it is new, also once its plan was opened.
  const fresh = open('work-0002');
  assert.equal(fileMark(record, fresh, 'slates/picker'), 'new');
  record = mergeSeen(record, { work: { 'work-0002': openedPatch(record, 'work-0002', start) } });
  assert.equal(fileMark(record, fresh, 'slates/picker'), 'new');
  assert.equal(filesPatch(record, 'work-0002', all, null), null);
});

test('a plan read again marks its sections changed or added since and its steps finished since, remembered as read once seen', () => {
  const heading = (id: string, words: string): HeadingNode => ({ type: 'element', tagName: 'h2', properties: { id }, children: [{ type: 'text', value: words }] });
  const paragraph = (words: string): HeadingNode => ({ type: 'element', tagName: 'p', children: [{ type: 'text', value: words }] });
  const plan = (design: string, extra: HeadingNode[] = []): HeadingNode => ({ type: 'root', children: [paragraph('Intro'), heading('why', 'Why'), paragraph('Because.'),
    { type: 'element', tagName: 'section', children: [heading('request', 'Request'), paragraph('Asked.')] }, heading('design', 'Design'), paragraph(design), ...extra] });
  const read = sectionDigests(plan('Two columns.'));
  assert.deepEqual(Object.keys(read), ['why', 'request', 'design'], 'by heading, a folded request looked into, the text before the first heading in none');
  const now = sectionDigests(plan('Three columns.', [heading('risks', 'Risks'), paragraph('None.')]));
  assert.deepEqual([...sectionChanges(read, now)], [['design', 'changed'], ['risks', 'added']]);
  assert.deepEqual([...sectionChanges(undefined, now)], [], 'a plan never read marks nothing');
  assert.deepEqual(readSections(undefined, now, new Set()), now, 'a plan never read is taken as read whole');
  assert.deepEqual(readSections(read, now, new Set(['why', 'request'])), read, 'a section not on screen keeps the text last read, an added one stays unknown');
  assert.deepEqual(readSections(read, now, new Set(['design', 'risks'])), now);
  const steps = [{ title: 'Build', status: 'done' }, { title: 'Test', status: 'doing' }];
  const done = doneDigests(steps);
  assert.deepEqual([...finishedSteps(done, [{ title: 'Build', status: 'done' }, { title: 'Test', status: 'done' }])], ['Test']);
  assert.deepEqual([...finishedSteps(undefined, steps)], []);
  const later = [{ title: 'Build', status: 'done' }, { title: 'Test', status: 'done' }];
  assert.deepEqual(readDone(done, later, new Set()), done, 'a step finished counts as read once seen');
  assert.deepEqual(readDone(done, later, new Set(['Test'])), doneDigests(later));
});

test('the roadmap marks the work its last visit did not have, none on a first visit', () => {
  const record = mergeSeen(null, { start: startPatch(start, [open('work-0001'), { id: 'work-0002', closed: true, turn: null }]) });
  assert.deepEqual([...roadmapNew(record.roadmap!, ['work-0001', 'work-0002', 'work-0003'])], ['work-0003'], 'closed work counts: it is what happened');
  assert.deepEqual([...roadmapNew(undefined, ['work-0001'])], []);
  const visited = mergeSeen(record, { roadmap: { at: '2026-11-30T10:00:00.000Z', ids: ['work-0001', 'work-0002', 'work-0003'] } });
  assert.deepEqual([...roadmapNew(visited.roadmap!, ['work-0001', 'work-0002', 'work-0003'])], []);
});

test("a change is sent as main's validator takes it: work that is not a work item and an over-long section key are left out, the rest kept", () => {
  const long = 'h'.repeat(301);
  const patch = sendable({
    start: { at: start, opened: ['work-0001', 'notes'], all: ['work-0001', 'notes'] },
    work: { 'work-0001': { opened: start, sections: { why: 'a', [long]: 'b' } }, notes: { opened: start } },
  });
  assert.deepEqual(patch, { start: { at: start, opened: ['work-0001'], all: ['work-0001'] }, work: { 'work-0001': { opened: start, sections: { why: 'a' } } } });
  assert.deepEqual(seenPatch(patch), patch);
});
