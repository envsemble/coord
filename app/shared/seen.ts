// What the app remembers the user has seen of a project's work, on this computer: kept by main in the
// home database (never in a planning folder), one record per project of the computer a window shows,
// so a paired computer's projects are remembered as this computer saw them. The window marks what is
// new against it: work that appeared or turned the user's turn since they last opened it, slates and
// diagrams not opened yet (or changed since), a plan's sections and steps changed since it was read,
// and the roadmap's work new since its last visit. Only types and the merge live here, so main, its
// validator and the window share them.

/**
 * A work item as the user last saw it. `opened`: when its plan was last opened (or, for work that was
 * there when the app began remembering, that moment); none while it was never opened. `files`: its
 * slates and diagrams opened, by their path in the work folder, each with the revision opened (a
 * diagram's digest; empty for a slate); none until its plan or one of them was first shown, when
 * everything it had counts as seen. `read`, `sections`, `done`: when its plan was last read, a digest
 * of each section of it then (by its heading's id), and digests of the titles of its ledger steps done then.
 */
export interface SeenWork {
  opened?: string;
  files?: Record<string, string>;
  read?: string;
  sections?: Record<string, string>;
  done?: string[];
}
/**
 * A project's record: since when the app remembers (`since`: what was there then counts as seen),
 * its work by ID, and what its roadmap had at its last visit (`roadmap`: when, and every work ID).
 */
export interface SeenRecord { since: string; work: Record<string, SeenWork>; roadmap: { at: string; ids: string[] } | null }
/**
 * A change to a record. `start`: the record to begin with when there is none (its work then, open or
 * closed, counts as opened, and the roadmap as visited with all its work); never replaces one. `work`:
 * fields of work items to set (`files` adds to those opened), or null to forget one (work gone).
 * `closed`: work closed, of which only when it was last opened is kept (its slates, diagrams and
 * plan no longer marked), so it does not read as never opened if it opens again. `roadmap`: the
 * roadmap as the user leaves it.
 */
export interface SeenPatch {
  start?: { at: string; opened: string[]; all: string[] };
  work?: Record<string, SeenWork | null>;
  closed?: string[];
  roadmap?: { at: string; ids: string[] };
}

/** How much a record holds: enough for a project of thousands of work items, never unbounded. */
export const seenLimits = { work: 5000, files: 500, sections: 1000, done: 1000, ids: 10000, key: 300, digest: 64 } as const;

/** The record a start begins: its work counted as opened then, its roadmap as visited with all of it. */
function begun(start: NonNullable<SeenPatch['start']>): SeenRecord {
  return { since: start.at, work: Object.fromEntries(start.opened.map(id => [id, { opened: start.at }])), roadmap: { at: start.at, ids: [...start.all] } };
}

/** A record with the change made. */
export function mergeSeen(record: SeenRecord | null, patch: SeenPatch): SeenRecord {
  // A record that never began (a change that came without its start) is no record: a start begins it.
  let base: SeenRecord;
  if (record?.since) base = record;
  else if (patch.start) base = begun(patch.start);
  else base = record ?? { since: '', work: {}, roadmap: null };
  const work = { ...base.work };
  for (const [id, change] of Object.entries(patch.work ?? {})) {
    if (change === null) { delete work[id]; continue; }
    const before = work[id] ?? {};
    work[id] = { ...before, ...change, ...change.files && { files: { ...before.files, ...change.files } } };
  }
  for (const id of patch.closed ?? []) {
    const opened = work[id]?.opened;
    if (opened) work[id] = { opened };
    else delete work[id];
  }
  return { since: base.since, work, roadmap: patch.roadmap ? { at: patch.roadmap.at, ids: [...patch.roadmap.ids] } : base.roadmap };
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isTexts = (value: unknown): value is Record<string, string> => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every(isText);
/** A stored work item's entry as read back: null when it is damaged (a field of the wrong kind), so it is dropped rather than read. */
function readWork(value: unknown): SeenWork | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { opened, files, read, sections, done } = value as Record<string, unknown>;
  const fine = (opened === undefined || isText(opened)) && (read === undefined || isText(read))
    && (files === undefined || isTexts(files)) && (sections === undefined || isTexts(sections))
    && (done === undefined || Array.isArray(done) && done.every(isText));
  return fine ? value as SeenWork : null;
}

/** A stored record as read back: null when it is not one (written by another version, say); a damaged work entry is dropped. */
export function readSeen(text: string | null): SeenRecord | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<SeenRecord>;
    if (!value || typeof value !== 'object' || typeof value.since !== 'string' || !value.work || typeof value.work !== 'object') return null;
    const work = Object.fromEntries(Object.entries(value.work).flatMap(([id, entry]) => {
      const read = readWork(entry);
      return read ? [[id, read]] : [];
    }));
    const roadmap = value.roadmap && typeof value.roadmap.at === 'string' && Array.isArray(value.roadmap.ids) ? { at: value.roadmap.at, ids: value.roadmap.ids.filter(isText) } : null;
    return { since: value.since, work, roadmap };
  } catch { return null; }
}
