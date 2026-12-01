// What is new to the user, against what the app remembers they have seen (shared/seen.ts): the
// rules each place marks by, kept apart from the places so they can be tested alone.
//
// - A work item is new until its plan is first opened, and marked again once it turns the user's
//   turn after they last opened it. Closed work is never marked.
// - A slate or diagram is new until it is first opened; a diagram changed since it was last opened
//   is updated. What a work item had when the app first showed it counts as seen.
// - A plan's section is changed when its text differs from when the plan was last read (or it is new
//   since), a ledger step finished when it is done now and was not then.
// - The roadmap's new work is what it did not have at its last visit.
//
// Nothing is new while the app remembers nothing of a project: what is there when it begins counts as seen.
import type { ProjectWork, Work } from '../types';
import type { SeenPatch, SeenRecord, SeenWork } from '../../shared/seen';

/** A work item as the marks need it: its ID, whether it is closed, and whose turn it is since when. */
export interface SeenSubject { id: string; closed: boolean; turn: { kind: string; since: string | null } | null }
/** A work item of the project list (the hub's) as a subject. */
export const listedSubject = (work: Pick<ProjectWork, 'id' | 'state' | 'turn'>): SeenSubject => ({ id: work.id, closed: work.state === 'closed', turn: work.turn ?? null });
/** A work item of a project's snapshot as a subject. */
export const workSubject = (work: Pick<Work, 'id' | 'location' | 'state'>): SeenSubject => ({ id: work.id, closed: work.location === 'archived', turn: work.state ?? null });

/** Where a project's record begins: its open work counts as opened at `at`, and the roadmap as visited with all its work. */
export function startPatch(at: string, work: readonly SeenSubject[]): NonNullable<SeenPatch['start']> {
  return { at, open: work.filter(item => !item.closed).map(item => item.id), all: work.map(item => item.id) };
}

/** Whether the app remembers anything of the project yet. */
const remembers = (record: SeenRecord | null | undefined): record is SeenRecord => Boolean(record?.since);

/** A work item's mark: new (never opened), turned the user's turn since last opened, or none. */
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

/** The sections of a plan changed since it was last read (`before`, null when it never was), by their heading's id. */
export function changedSections(before: Record<string, string> | undefined, now: Record<string, string>): Set<string> {
  if (!before) return new Set();
  return new Set(Object.keys(now).filter(id => before[id] !== now[id]));
}

/** The digests of the titles of the ledger steps done. */
export const doneDigests = (steps: readonly { title: string; status: string }[]) => steps.filter(step => step.status === 'done').map(step => digest(step.title));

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
 * The work a record can forget, as the project list names its work (`listed`): closed work, and work
 * it no longer has that was last opened over a week before `now` (removed, or moved to another number).
 */
export function prunePatch(record: SeenRecord | null | undefined, listed: { open: ReadonlySet<string>; closed: ReadonlySet<string> }, now: number): Record<string, null> | null {
  if (!record) return null;
  const gone = Object.entries(record.work).filter(([id, entry]) => listed.closed.has(id)
    || (!listed.open.has(id) && !(now - Date.parse(entry.opened ?? record.since) < goneAfter))).map(([id]) => id);
  return gone.length ? Object.fromEntries(gone.map(id => [id, null])) : null;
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
