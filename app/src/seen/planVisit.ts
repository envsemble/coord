// A visit to a plan page, as what the user has seen of it: a pure state machine, so the order of a
// visit is written down and tested (planVisit.test.ts), and usePlanSeen only feeds it what happens
// and writes what it says to remember.
//
// A visit opens (the work item counts as opened, and the plan as last read is held for the whole
// visit, so the marks stay while they are read); the reader draws the plan's sections; sections and
// ledger steps come on screen; the ledger's steps change while it is open; the user may mark the plan
// read; then they leave (the work item was seen until then). Each step returns what to remember, if
// anything. A section counts as read once its heading has been on screen (so a long section counts
// from its first lines), a step once its line has, never because it was drawn below the fold. The
// plan counts as read once all that was new to the user has come on screen (or they marked it read),
// so the next visit's "since you last read it" says when they last caught up; a visit that showed
// nothing new, or only part of it, leaves that time as it was (each section shown is still remembered).
import type { SeenRecord, SeenWork } from '../../shared/seen';
import { doneDigests, finishedSteps, openedPatch, readDone, readSections, sectionChanges, type SectionChange } from './marks';

type Step = { title: string; status: string };
export interface PlanVisit {
  workId: string;
  /** The plan as it was last read before this visit: the marks compare with it. Null when it never was. */
  before: SeenWork | null;
  /** What is remembered of the work item: as it was when the visit began, with what the visit remembered since. */
  stored: SeenWork;
  /** The plan's sections as the reader drew them (a digest by heading id); null until it has. */
  sections: Record<string, string> | null;
  /** Whether the page draws the plan's sections: not when it shows a README or a file not in Markdown, read by its steps alone. */
  drawsSections: boolean;
  /** The ledger's steps as they are now. */
  steps: readonly Step[];
  /** What has been on screen this visit: sections by their heading's id, steps by title. */
  shown: { sections: ReadonlySet<string>; steps: ReadonlySet<string> };
}

export type PlanVisitEvent =
  | { type: 'drawn'; sections: Record<string, string>; at: string }
  | { type: 'steps'; steps: readonly Step[]; at: string }
  | { type: 'shown'; sections: readonly string[]; steps: readonly string[]; at: string }
  | { type: 'markRead'; at: string }
  | { type: 'leave'; at: string };

/** A visit and what it says to remember now (null: nothing). */
export interface VisitStep { visit: PlanVisit; remember: SeenWork | null }

/**
 * Whether two of a visit's values (sections by id, digests in order) are alike. By their JSON, so the
 * order of an object's keys counts: sound as each is built the one way, in the plan's order.
 */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const merged = (visit: PlanVisit, remember: SeenWork | null): VisitStep => ({ visit: remember ? { ...visit, stored: { ...visit.stored, ...remember } } : visit, remember });

/**
 * What the visit has read so far, to remember: the sections on screen and the steps finished that have
 * been on screen, and, when that is something the user had not read (a section new or changed, a step
 * finished, or the plan read for the first time) and it leaves nothing new unshown (every section as it
 * is now, every step done), that the plan was read now. A page that draws no sections (a README) is
 * read by its steps alone; one that will, not before the reader has drawn them.
 */
function reading(visit: PlanVisit, at: string): VisitStep {
  let remember: SeenWork | null = null, fresh = false, all = !visit.drawsSections;
  if (visit.sections) {
    const stored = visit.stored.sections, sections = readSections(stored, visit.sections, visit.shown.sections);
    if (!same(stored, sections)) remember = { sections };
    fresh = !stored || Object.entries(sections).some(([id, text]) => stored[id] !== text);
    all = same(sections, visit.sections);
  }
  const done = readDone(visit.stored.done, visit.steps, visit.shown.steps);
  if (!same(visit.stored.done, done)) remember = { ...remember, done };
  const known = new Set(visit.stored.done);
  fresh ||= done.some(step => !known.has(step));
  all &&= same(done, doneDigests(visit.steps));
  return merged(visit, remember && fresh && all ? { ...remember, read: at } : remember);
}

/**
 * A visit opening `workId` at `at`, with the sections the reader has drawn already (null when it has
 * not, or `drawsSections` false when the page draws none) and the ledger's steps: the work item is
 * opened, and what it has read already is remembered.
 */
export function openVisit(record: SeenRecord | null, workId: string, sections: Record<string, string> | null, steps: readonly Step[], at: string, drawsSections = true): VisitStep {
  const before = record?.work[workId] ?? null;
  const opened = openedPatch(record, workId, at);
  const visit: PlanVisit = { workId, before, stored: { ...before, ...opened }, sections, drawsSections, steps, shown: { sections: new Set(), steps: new Set() } };
  const next = reading(visit, at);
  return { visit: next.visit, remember: { ...opened, ...next.remember } };
}

/** The visit after `event`, and what to remember. */
export function visitStep(visit: PlanVisit, event: PlanVisitEvent): VisitStep {
  switch (event.type) {
    case 'drawn': return same(visit.sections, event.sections) ? { visit, remember: null } : reading({ ...visit, sections: event.sections }, event.at);
    case 'steps': return same(visit.steps, event.steps) ? { visit, remember: null } : reading({ ...visit, steps: event.steps }, event.at);
    case 'shown': {
      const sections = event.sections.filter(id => !visit.shown.sections.has(id)), steps = event.steps.filter(title => !visit.shown.steps.has(title));
      if (!sections.length && !steps.length) return { visit, remember: null };
      return reading({ ...visit, shown: { sections: new Set([...visit.shown.sections, ...sections]), steps: new Set([...visit.shown.steps, ...steps]) } }, event.at);
    }
    // All of it read as it is now: the marks go, compared from here on with the plan as it is.
    case 'markRead': {
      const read = { sections: visit.sections ?? visit.before?.sections, done: doneDigests(visit.steps) };
      return merged({ ...visit, before: { ...visit.before, ...read } }, { ...read, read: event.at });
    }
    // Left: it was seen until now, a turn it took meanwhile with it.
    case 'leave': return merged(visit, { opened: event.at });
  }
}

/** What a visit marks: the sections changed or added and the steps finished since the plan was last read, and when that was. */
export function visitMarks(visit: PlanVisit): { sections: Map<string, SectionChange>; steps: Set<string>; read: string | null } {
  return { sections: sectionChanges(visit.before?.sections, visit.sections ?? {}), steps: finishedSteps(visit.before?.done, visit.steps), read: visit.before?.read ?? null };
}
