import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSeen, type SeenRecord, type SeenWork } from '../../shared/seen.ts';
import { doneDigests } from './marks.ts';
import { openVisit, visitMarks, visitStep, type PlanVisit, type PlanVisitEvent } from './planVisit.ts';

const at = (hour: number) => `2026-11-30T${String(hour).padStart(2, '0')}:00:00.000Z`;

test('a visit to a plan: opened, its sections read as they come on screen, marked read, left, marked again next time only for what changed since, and read only once all that is new has shown', () => {
  const read = { why: 'a', design: 'b' };
  const steps = [{ title: 'Build', status: 'done' }, { title: 'Test', status: 'done' }];
  let record: SeenRecord = { since: at(0), work: { 'work-0001': { opened: at(1), read: at(1), sections: read, done: doneDigests(steps.slice(0, 1)) } }, roadmap: null };
  const written: SeenWork[] = [];
  const remember = (step: { visit: PlanVisit; remember: SeenWork | null }) => {
    if (step.remember) { written.push(step.remember); record = mergeSeen(record, { work: { 'work-0001': step.remember } }); }
    return step.visit;
  };
  const on = (visit: PlanVisit, event: PlanVisitEvent) => remember(visitStep(visit, event));

  // Opened: the work item counts as opened, and the plan as last read is held for the visit.
  const now = { why: 'a', design: 'c', risks: 'd' };
  let visit = remember(openVisit(record, 'work-0001', null, steps, at(5)));
  assert.deepEqual(written, [{ opened: at(5) }], 'nothing read before the reader draws it');
  visit = on(visit, { type: 'drawn', sections: now, at: at(5) });
  assert.deepEqual(written, [{ opened: at(5) }], 'drawn below the fold is not read');
  assert.deepEqual(visitMarks(visit), { sections: new Map([['design', 'changed'], ['risks', 'added']]), steps: new Set(['Test']), read: at(1) });

  // Coming on screen: read, while the marks stay for the visit; the plan counts as read only once
  // nothing new is left unshown, so a partial read leaves "last read" as it was.
  visit = on(visit, { type: 'shown', sections: ['design'], steps: ['Test'], at: at(6) });
  assert.deepEqual(written.at(-1), { sections: { why: 'a', design: 'c' }, done: doneDigests(steps) });
  assert.equal(record.work['work-0001']!.read, at(1), 'the added section is not read yet');
  assert.equal(on(visit, { type: 'shown', sections: ['design'], steps: [], at: at(6) }), visit, 'seen again: nothing new');
  const half = '2026-11-30T06:30:00.000Z';
  visit = on(visit, { type: 'shown', sections: ['risks'], steps: [], at: half });
  assert.deepEqual(written.at(-1), { sections: now, read: half });
  assert.equal(visitMarks(visit).sections.size, 2);

  // Mark as read: all of it, and the marks go.
  visit = on(visit, { type: 'markRead', at: at(7) });
  assert.deepEqual(record.work['work-0001']!.sections, now);
  assert.deepEqual(visitMarks(visit), { sections: new Map(), steps: new Set(), read: at(1) });
  visit = on(visit, { type: 'leave', at: at(8) });
  assert.equal(record.work['work-0001']!.opened, at(8));

  // Again, after a step finished: only it is marked, against the time the plan was last read.
  const later = [...steps, { title: 'Ship', status: 'done' }];
  let again = remember(openVisit(record, 'work-0001', now, later, at(9)));
  assert.deepEqual(visitMarks(again), { sections: new Map(), steps: new Set(['Ship']), read: at(7) });
  // Left with only what it had read on screen: the plan was last read when it was, not on this visit.
  again = on(again, { type: 'shown', sections: ['why', 'design'], steps: ['Build'], at: at(10) });
  on(again, { type: 'leave', at: at(11) });
  assert.equal(record.work['work-0001']!.read, at(7));

  // A page that draws no sections (a README) is read by its steps alone; a plan the reader has not drawn yet is not.
  const page = (drawsSections: boolean) => visitStep(openVisit(record, 'work-0001', null, [...later, { title: 'Docs', status: 'done' }], at(12), drawsSections).visit,
    { type: 'shown', sections: [], steps: ['Ship', 'Docs'], at: at(13) }).remember;
  assert.equal(page(false)?.read, at(13));
  assert.equal(page(true)?.read, undefined);
});
