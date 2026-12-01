// What is new to the user, against what the app remembers they have seen (shared/seen.ts): the
// rules each place marks by, kept apart from the places so they can be tested alone.
//
// - A work item is new until its plan is first opened, and updated once it turns the user's turn
//   after they last opened it. Closed work is never marked.
// - A slate or diagram is new until it is first opened; a diagram changed since it was last opened
//   is updated. What a work item had when the app first showed it counts as seen.
// - A plan's section is changed when its text differs from when it was last read, added when it is
//   new since; a ledger step finished when it is done now and was not then. A section or step counts
//   as read once it has been on screen (or the user marks the plan read), never merely drawn.
// - The roadmap's new work is what it did not have at its last visit.
//
// Nothing is new while the app remembers nothing of a project: what is there when it begins counts as seen.
import { isWorkId } from '@envsemble/coord/planning/ids';
import type { ProjectWork, Work } from '../types';
import { seenLimits, type SeenPatch, type SeenRecord, type SeenWork } from '../../shared/seen';

/** A work item as the marks need it: its ID, whether it is closed, and whose turn it is since when. */
export interface SeenSubject { id: string; closed: boolean; turn: { kind: string; since: string | null } | null }
/** A work item of the project list (the hub's) as a subject. */
export const listedSubject = (work: Pick<ProjectWork, 'id' | 'state' | 'turn'>): SeenSubject => ({ id: work.id, closed: work.state === 'closed', turn: work.turn ?? null });
/** A work item of a project's snapshot as a subject. */
export const workSubject = (work: Pick<Work, 'id' | 'location' | 'state'>): SeenSubject => ({ id: work.id, closed: work.location === 'archived', turn: work.state ?? null });

/**
 * Where a project's record begins: its work counts as opened at `at`, closed work too (so work that
 * opens again does not read as never opened), and the roadmap as visited with all its work.
 */
export function startPatch(at: string, work: readonly SeenSubject[]): NonNullable<SeenPatch['start']> {
  const ids = work.map(item => item.id);
  return { at, opened: ids, all: ids };
}

/** Whether main takes an ID as a work item's (its validator's rule: a work ID of at most 32 characters). */
const sendableId = (id: string) => isWorkId(id) && id.length <= 32;
/**
 * A change as main takes it: what its validator would refuse, and with it the whole change (that a
 * plan was opened, say), is left out. That is work whose ID is not a work ID (a registry entry of
 * another kind) and a section whose heading's id is longer than a key may be (that section is then
 * marked again on the next visit, as one never read).
 */
export function sendable(patch: SeenPatch): SeenPatch {
  const ids = (list: readonly string[]) => list.filter(sendableId);
  const keyed = (entry: SeenWork | null) => entry?.sections ? { ...entry, sections: Object.fromEntries(Object.entries(entry.sections).filter(([key]) => key.length > 0 && key.length <= seenLimits.key)) } : entry;
  return {
    ...patch.start && { start: { ...patch.start, opened: ids(patch.start.opened), all: ids(patch.start.all) } },
    ...patch.work && { work: Object.fromEntries(Object.entries(patch.work).filter(([id]) => sendableId(id)).map(([id, entry]) => [id, keyed(entry)])) },
    ...patch.closed && { closed: ids(patch.closed) },
    ...patch.roadmap && { roadmap: { ...patch.roadmap, ids: ids(patch.roadmap.ids) } },
  };
}

/** Whether the app remembers anything of the project yet. */
const remembers = (record: SeenRecord | null | undefined): record is SeenRecord => Boolean(record?.since);

/** A work item's mark: new (never opened), turned the user's turn since it was last opened (`turn`, shown as Updated), or none. */
export function workMark(record: SeenRecord | null | undefined, work: SeenSubject): 'new' | 'turn' | null {
  if (!remembers(record) || work.closed) return null;
  const opened = record.work[work.id]?.opened;
  if (!opened) return 'new';
  // The state's time is its host's clock, `opened` this computer's: between computers a skew of a few
  // minutes can move a turn taken just as the plan was opened to either side of it.
  const since = work.turn?.kind === 'your_turn' && work.turn.since ? Date.parse(work.turn.since) : NaN;
  return since > Date.parse(opened) ? 'turn' : null;
}

/**
 * What to remember as a work item's plan is opened at `at`. Work that appeared since the app began
 * remembering has opened none of its slates and diagrams yet; work that was there keeps them unknown
 * until its plan shows them (filesPatch).
 */
export function openedPatch(record: SeenRecord | null | undefined, workId: string, at: string): SeenWork {
  return remembers(record) && !record.work[workId] ? { opened: at, files: {} } : { opened: at };
}

/**
 * The changes that undo taking work as seen at `at`: each entry of `ids` that is still as that left it
 * (`now`: the record as it is, its entry opened at `at`) is put back as it was before (`before`):
 * forgotten, then restored whole. One opened since (its plan, say, in the meantime) stays seen.
 */
export function restorePatches(before: SeenRecord | null | undefined, now: SeenRecord | null | undefined, ids: readonly string[], at: string): Pick<SeenPatch, 'work'>[] {
  const left = ids.filter(id => now?.work[id]?.opened === at);
  const had = left.filter(id => before?.work[id]);
  if (!left.length) return [];
  return [{ work: Object.fromEntries(left.map(id => [id, null])) }, ...had.length ? [{ work: Object.fromEntries(had.map(id => [id, before!.work[id]])) }] : []];
}

/**
 * The slates and diagrams of a work item the user has opened, by their path in the work folder: none
 * opened for work that appeared since the app began remembering; undefined while what it had is not
 * taken as seen yet (work that was there then, until its plan shows).
 */
export function openedFiles(record: SeenRecord | null | undefined, workId: string): Record<string, string> | undefined {
  if (!remembers(record)) return undefined;
  const entry = record.work[workId];
  return entry ? entry.files : {};
}

/** A slate's or diagram's mark (`revision`: a diagram's digest, empty for a slate): new until opened, updated when changed since. */
export function fileMark(record: SeenRecord | null | undefined, work: SeenSubject, path: string, revision = ''): 'new' | 'updated' | null {
  if (work.closed) return null;
  const files = openedFiles(record, work.id);
  if (!files) return null;
  if (!(path in files)) return 'new';
  return revision && files[path] && files[path] !== revision ? 'updated' : null;
}

/**
 * What to remember of a work item's slates and diagrams as one of them is opened, or its plan shows
 * them (`opened` null): the one opened at its revision, and, the first time for work that was there
 * when the app began remembering, everything it has (`all`, by path, with revisions) as seen.
 */
export function filesPatch(record: SeenRecord | null | undefined, workId: string, all: Record<string, string>, opened: { path: string; revision: string } | null): SeenWork | null {
  const known = remembers(record) && record.work[workId] !== undefined && record.work[workId].files === undefined;
  if (!known && !opened) return null;
  return { files: { ...known ? all : {}, ...opened && { [opened.path]: opened.revision } } };
}

/** How a section differs from when it was last read: its text changed, or it was not there. */
export type SectionChange = 'changed' | 'added';
/**
 * The sections of a plan changed or added since they were last read (`before`, undefined when the
 * plan never was), by their heading's id, in the plan's order.
 */
export function sectionChanges(before: Record<string, string> | undefined, now: Record<string, string>): Map<string, SectionChange> {
  if (!before) return new Map();
  return new Map(Object.keys(now).filter(id => before[id] !== now[id]).map(id => [id, id in before ? 'changed' : 'added']));
}

/**
 * The sections of a plan to remember as read (`stored`: as remembered, undefined when the plan was
 * never read; `now`: as it is; `seen`: the ids of those on screen). A plan never read is taken as
 * read whole, as everything is when the app begins remembering; after that a section counts as read
 * only once it was on screen: one not seen keeps the text last read (an added one stays unknown), so
 * it is still marked next time. Sections the plan no longer has are forgotten.
 */
export function readSections(stored: Record<string, string> | undefined, now: Record<string, string>, seen: ReadonlySet<string>): Record<string, string> {
  if (!stored) return { ...now };
  return Object.fromEntries(Object.entries(now).flatMap(([id, text]) => seen.has(id) || stored[id] === text ? [[id, text]] : id in stored ? [[id, stored[id]]] : []));
}

/** The digests of the titles of the ledger steps done. */
export const doneDigests = (steps: readonly { title: string; status: string }[]) => steps.filter(step => step.status === 'done').map(step => digest(step.title));

/**
 * The ledger steps to remember as done (`stored`: as remembered, undefined when the plan was never
 * read; `seen`: the titles of the steps on screen): a step finished since counts only once it was seen.
 */
export function readDone(stored: readonly string[] | undefined, steps: readonly { title: string; status: string }[], seen: ReadonlySet<string>): string[] {
  if (!stored) return doneDigests(steps);
  const known = new Set(stored);
  return steps.filter(step => step.status === 'done' && (known.has(digest(step.title)) || seen.has(step.title))).map(step => digest(step.title));
}

/** The titles of the ledger steps finished since the plan was last read (`before`: the digests of those done then; none when it never was). */
export function finishedSteps(before: readonly string[] | undefined, steps: readonly { title: string; status: string }[]): Set<string> {
  if (!before) return new Set();
  const done = new Set(before);
  return new Set(steps.filter(step => step.status === 'done' && !done.has(digest(step.title))).map(step => step.title));
}

/** The work of a roadmap that its last visit (`before`) did not have; none on a first visit. */
export function roadmapNew(before: SeenRecord['roadmap'] | undefined, ids: readonly string[]): Set<string> {
  if (!before) return new Set();
  const known = new Set(before.ids);
  return new Set(ids.filter(id => !known.has(id)));
}

/** How long work the project list does not name is kept: a listing a moment behind another window's opening must not forget it. */
const goneAfter = 7 * 24 * 60 * 60 * 1000;
/**
 * What a record can forget, as the project list names its work (`listed`): of closed work all but
 * when it was last opened (`closed`), and work it no longer has that was last opened over a week
 * before `now` (`work`: removed, or moved to another number). Null when there is nothing to forget.
 */
export function prunePatch(record: SeenRecord | null | undefined, listed: { open: ReadonlySet<string>; closed: ReadonlySet<string> }, now: number): Pick<SeenPatch, 'work' | 'closed'> | null {
  if (!record) return null;
  const entries = Object.entries(record.work);
  const closed = entries.filter(([id, entry]) => listed.closed.has(id) && Object.keys(entry).some(key => key !== 'opened')).map(([id]) => id);
  const gone = entries.filter(([id, entry]) => !listed.closed.has(id) && !listed.open.has(id) && !(now - Date.parse(entry.opened ?? record.since) < goneAfter)).map(([id]) => id);
  if (!closed.length && !gone.length) return null;
  return { ...closed.length ? { closed } : {}, ...gone.length ? { work: Object.fromEntries(gone.map(id => [id, null])) } : {} };
}

/** A short digest of a text (FNV-1a, 32 bits, in base 36): equal texts, equal digests. */
export function digest(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}
