// A plan page read against what the user saw of it last time: the work item counts as opened while
// its plan shows (from when it opens to when it is left), and the page marks its sections and ledger
// steps changed since the time before, which it keeps for the whole visit so the marks stay while
// they are read. A section or step is remembered as read once it has been on screen, never because
// it was drawn below the fold: a section once its heading has been (so a long section counts as read
// from its first lines), a step once its line has. Mark as read takes the whole plan as read.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SeenWork } from '../../shared/seen';
import type { LedgerStep, Snapshot, Work } from '../types';
import { useWindow } from '../window/windowContext';
import { doneDigests, finishedSteps, openedPatch, readDone, readSections, sectionChanges, workSubject, type SectionChange } from './marks';
import { rememberWork, useSeenRecord } from './seenStore';

/** What a plan page marks: its sections changed or added and steps finished since the plan was last read, and when that was. */
export interface PlanChanges {
  /** By heading id, in the plan's order. */
  sections: ReadonlyMap<string, SectionChange>;
  /** By title. */
  steps: ReadonlySet<string>;
  /** When the user last read the plan, before this visit. */
  read: string | null;
  /** The reader reports its sections' digests here as it draws them. */
  onDigests(digests: Record<string, string>): void;
  /** Take the plan as read as it is now, all of it: the marks go. */
  markRead(): void;
}

/** Whether two values stored as JSON are the same: the record's fields are plain data, so their text compares them. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What has been on screen this visit: sections by their heading's id, ledger steps by title. */
interface OnScreen { workId: string; sections: ReadonlySet<string>; steps: ReadonlySet<string> }

/**
 * The sections (`ids`, by their heading's id in the plan's reading) and ledger steps of the plan
 * page that have been on screen since `workId` opened. A heading folded away is not on screen.
 */
function useOnScreen(workId: string | null, ids: readonly string[], stepsKey: string): OnScreen | null {
  const [seen, setSeen] = useState<OnScreen | null>(null);
  const idsKey = ids.join('\n');
  useEffect(() => {
    if (!workId) return;
    const reading = document.getElementById('plan-reading');
    const keys = new Map<Element, { kind: 'sections' | 'steps'; key: string }>();
    for (const id of ids) {
      const element = reading?.querySelector('#' + CSS.escape(id));
      if (element) keys.set(element, { kind: 'sections', key: id });
    }
    for (const element of document.querySelectorAll<HTMLElement>('.ledger-step[data-step]')) keys.set(element, { kind: 'steps', key: element.dataset.step! });
    const observer = new IntersectionObserver(entries => {
      const shown = entries.filter(entry => entry.isIntersecting).map(entry => keys.get(entry.target)!);
      if (!shown.length) return;
      setSeen(current => {
        const base = current?.workId === workId ? current : { workId, sections: new Set<string>(), steps: new Set<string>() };
        const fresh = shown.filter(({ kind, key }) => !base[kind].has(key));
        if (!fresh.length) return base;
        const next = { workId, sections: new Set(base.sections), steps: new Set(base.steps) };
        for (const { kind, key } of fresh) next[kind].add(key);
        return next;
      });
    });
    for (const element of keys.keys()) observer.observe(element);
    return () => observer.disconnect();
  }, [workId, idsKey, stepsKey]);
  return seen?.workId === workId ? seen : null;
}

const nothing: ReadonlySet<string> = new Set();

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
  // Taken once per visit (`kept` turning true), not on every change of the record, which this page itself changes.
  const readOn = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || kept) return;
    readOn.current = null;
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
  const entry = record?.work[work.id];
  const sections = digests?.workId === work.id ? digests.value : null;
  const steps: LedgerStep[] = work.progress?.steps ?? [];
  const stepsKey = steps.map(step => step.status + ':' + step.title).join('\n');
  const onScreen = useOnScreen(kept ? work.id : null, sections ? Object.keys(sections) : [], stepsKey);
  // What has been on screen is read: written as it shows (the record's own changes, written back by
  // this effect, are left out of its dependencies so a write never sets off another), and once each
  // visit even when nothing changed, so the next visit says when the plan was last read.
  useEffect(() => {
    if (!kept || !sections) return;
    const next = readSections(entry?.sections, sections, onScreen?.sections ?? nothing);
    if (readOn.current === work.id && same(entry?.sections, next)) return;
    readOn.current = work.id;
    remember({ sections: next, read: new Date().toISOString() });
  }, [Boolean(kept), sections, onScreen]);
  useEffect(() => {
    if (!kept) return;
    const next = readDone(entry?.done, steps, onScreen?.steps ?? nothing);
    if (!same(entry?.done, next)) remember({ done: next });
  }, [Boolean(kept), stepsKey, onScreen]);
  // The marks compare with the plan as it was before this visit, so they stay while it is read.
  const changed = useMemo(() => sectionChanges(kept?.entry?.sections, sections ?? {}), [kept, sections]);
  const finished = useMemo(() => finishedSteps(kept?.entry?.done, steps), [kept, stepsKey]);
  const onDigests = useCallback((value: Record<string, string>) => setDigests({ workId: work.id, value }), [work.id]);
  if (!kept) return null;
  return {
    sections: changed, steps: finished, read: kept.entry?.read ?? null, onDigests,
    markRead: () => {
      const read = { sections: sections ?? kept.entry?.sections, done: doneDigests(steps) };
      remember({ ...read, read: new Date().toISOString() });
      setBefore({ workId: work.id, entry: { ...kept.entry, ...read } });
    },
  };
}
