// What the window knows of what the user has seen, by project: the records main keeps (shared/seen.ts),
// read once per project and kept up to date as this window changes them and as other windows of the
// same computer do. A change shows at once and is sent to main, whose answer is the record from then on.
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '../api';
import { mergeSeen, type SeenPatch, type SeenRecord, type SeenWork } from '../../shared/seen';
import { sendable, startPatch, type SeenSubject } from './marks';

/** The records read, by project ID (null: none kept yet); a project not read yet is absent. */
let records: ReadonlyMap<string, SeenRecord | null> = new Map();
const reading = new Set<string>();
const listeners = new Set<() => void>();
/** The last change sent per project: only its answer replaces the record, so an older answer never undoes a newer change. */
const sent = new Map<string, number>();
let sends = 0;
let listening = false;
/** Projects whose record main refused to begin: not begun again by this window, which would only be refused again, and again. */
const refused = new Set<string>();

function set(projectId: string, record: SeenRecord | null) {
  records = new Map([...records, [projectId, record]]);
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  if (!listening) {
    listening = true;
    // A record changed (in another window, say); one this window is changing waits for its own answer.
    api.onSeenChanged(({ projectId, record }) => { if (!sent.has(projectId)) set(projectId, record); });
  }
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function read(projectIds: readonly string[]) {
  const missing = projectIds.filter(id => !records.has(id) && !reading.has(id));
  if (!missing.length) return;
  for (const id of missing) reading.add(id);
  api.seen(missing).then(found => {
    for (const id of missing) { reading.delete(id); if (!records.has(id)) set(id, found[id] ?? null); }
  }, () => { for (const id of missing) reading.delete(id); });
}

/** The records of these projects as far as they are read (the same map until one changes). */
export function useSeen(projectIds: readonly string[]): ReadonlyMap<string, SeenRecord | null> {
  const shown = useSyncExternalStore(subscribe, () => records);
  const key = projectIds.join('\n');
  useEffect(() => { read(projectIds); }, [key]);
  return shown;
}
/** A project's record as the window has it now, for a handler that runs after the render it came from (undefined until read). */
export const seenRecord = (projectId: string): SeenRecord | null | undefined => records.get(projectId);
/** One project's record: undefined until it is read, null when none is kept yet. */
export const useSeenRecord = (projectId: string): SeenRecord | null | undefined => useSeen([projectId]).get(projectId);

/**
 * Change what the app remembers of a project. `work` is its work as the window has it: when no record
 * is known to be kept, the change begins one, in which that work counts as seen (main never replaces
 * a record that is there).
 */
export function rememberSeen(projectId: string, change: Omit<SeenPatch, 'start'>, work: readonly SeenSubject[]) {
  const record = records.get(projectId) ?? null;
  const patch = sendable(record?.since ? change : { ...change, start: startPatch(new Date().toISOString(), work) });
  set(projectId, mergeSeen(record, patch));
  const call = ++sends;
  sent.set(projectId, call);
  api.rememberSeen(projectId, patch).then(answer => {
    if (sent.get(projectId) !== call) return;
    sent.delete(projectId);
    set(projectId, answer);
  }, () => {
    if (sent.get(projectId) !== call) return;
    // Refused (or main was not reached): the record shown is read again, so it is main's.
    sent.delete(projectId);
    if (patch.start) refused.add(projectId);
    records = new Map([...records].filter(([id]) => id !== projectId));
    read([projectId]);
  });
}
/** Remember one work item's fields. */
export const rememberWork = (projectId: string, workId: string, fields: SeenWork, work: readonly SeenSubject[]) => rememberSeen(projectId, { work: { [workId]: fields } }, work);
/** Begin a project's record when the app keeps none yet, with its work as it is now counting as seen. */
export function startSeen(projectId: string, work: readonly SeenSubject[]) {
  const record = records.get(projectId);
  if (record !== undefined && !record?.since && !sent.has(projectId) && !refused.has(projectId)) rememberSeen(projectId, {}, work);
}
/** A project's record, or the one a change would begin with the window's work (`work`) when none is kept yet. */
export const recordOrStart = (record: SeenRecord | null, work: readonly SeenSubject[]): SeenRecord => record ?? mergeSeen(null, { start: startPatch(new Date().toISOString(), work) });
