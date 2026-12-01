// A plan page read against what the user saw of it last time: the work item counts as opened while
// its plan shows (from when it opens to when it is left), its sections and ledger steps are
// remembered as read as they show, and the page marks what changed since the time before, which it
// keeps for the whole visit so the marks stay while they are read, until the user marks it read.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SeenWork } from '../../shared/seen';
import type { LedgerStep, Snapshot, Work } from '../types';
import { useWindow } from '../window/windowContext';
import { changedSections, doneDigests, finishedSteps, openedPatch, workSubject } from './marks';
import { rememberWork, useSeenRecord } from './seenStore';

/** What a plan page marks: its sections changed and steps finished since the plan was last read, and when that was. */
export interface PlanChanges {
  sections: ReadonlySet<string>; steps: ReadonlySet<string>;
  /** When the user last read the plan, before this visit. */
  read: string | null;
  /** The reader reports its sections' digests here as it draws them. */
  onDigests(digests: Record<string, string>): void;
  /** Take the plan as read as it is now: the marks go. */
  markRead(): void;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function usePlanSeen(work: Work, snapshot: Snapshot): PlanChanges | null {
  const { projectId } = useWindow();
  const record = useSeenRecord(projectId);
  const subjects = useRef(snapshot.work);
  subjects.current = snapshot.work;
  const remember = (fields: SeenWork) => rememberWork(projectId, work.id, fields, subjects.current.map(workSubject));
  // The plan as it was last read, held for this visit; taken once the record is read.
  const [before, setBefore] = useState<{ workId: string; entry: SeenWork | null } | null>(null);
  const kept = before?.workId === work.id ? before : null;
  const [digests, setDigests] = useState<{ workId: string; value: Record<string, string> } | null>(null);
  // Closed work is never marked, and the hub forgets it: its plan is read without being remembered.
  const loaded = record !== undefined && work.location !== 'archived';
  useEffect(() => {
    if (!loaded || kept) return;
    setBefore({ workId: work.id, entry: record?.work[work.id] ?? null });
    remember(openedPatch(record, work.id, new Date().toISOString()));
  }, [loaded, work.id, Boolean(kept)]);
  // Leaving the plan, it was seen until then: a turn it took meanwhile was seen with it.
  useEffect(() => {
    if (!kept) return;
    // Left: for another page, or as the window closes or reloads (which leave no page to unmount).
    const leave = () => remember({ opened: new Date().toISOString() });
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, [Boolean(kept), work.id]);
  // What shows is read: the sections as the reader drew them, and the steps done.
  const entry = record?.work[work.id];
  const sections = digests?.workId === work.id ? digests.value : null;
  // Read once each visit (so the next one says when), and again whenever the sections change while it shows.
  const readOn = useRef<string | null>(null);
  useEffect(() => {
    if (!kept || !sections || (readOn.current === work.id && same(entry?.sections, sections))) return;
    readOn.current = work.id;
    remember({ sections, read: new Date().toISOString() });
  }, [Boolean(kept), sections]);
  const steps: LedgerStep[] = work.progress?.steps ?? [];
  const done = doneDigests(steps);
  useEffect(() => {
    if (kept && !same(entry?.done, done)) remember({ done });
  }, [Boolean(kept), done.join()]);
  const changed = useMemo(() => changedSections(kept?.entry?.sections, sections ?? {}), [kept, sections]);
  const finished = useMemo(() => finishedSteps(kept?.entry?.done, steps), [kept, steps]);
  const onDigests = useCallback((value: Record<string, string>) => setDigests({ workId: work.id, value }), [work.id]);
  if (!kept) return null;
  return {
    sections: changed, steps: finished, read: kept.entry?.read ?? null, onDigests,
    markRead: () => setBefore({ workId: work.id, entry: { ...kept.entry, sections: sections ?? kept.entry?.sections, done } }),
  };
}
