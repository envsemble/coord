// A plan page read against what the user saw of it last time. The visit itself, what it marks and
// what it remembers, is the state machine in planVisit.ts; this hook only feeds it what happens on
// the page (the plan opens and is left, the reader draws its sections, sections and ledger steps come
// on screen, the steps change, Mark as read) and writes what it says to remember.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot, Work } from '../types';
import { useWindow } from '../window/windowContext';
import { workSubject, type SectionChange } from './marks';
import { openVisit, visitMarks, visitStep, type PlanVisit, type PlanVisitEvent, type VisitStep } from './planVisit';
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

/**
 * Reports the sections (`ids`, by their heading's id in the plan's reading) and ledger steps of the
 * plan page as they come on screen while `workId` is open. A heading folded away is not on screen.
 */
function useOnScreen(workId: string | null, ids: readonly string[], stepsKey: string, onShown: (sections: string[], steps: string[]) => void) {
  const idsKey = ids.join('\n');
  useEffect(() => {
    if (!workId) return;
    const reading = document.getElementById('plan-reading');
    const keys = new Map<Element, { kind: 'sections' | 'steps'; key: string }>();
    for (const id of ids) {
      const element = reading?.querySelector('#' + CSS.escape(id));
      if (element) keys.set(element, { kind: 'sections', key: id });
    }
    for (const element of document.querySelectorAll<HTMLElement>('[data-seen-steps] .ledger-step[data-step]')) keys.set(element, { kind: 'steps', key: element.dataset.step! });
    const observer = new IntersectionObserver(entries => {
      const shown = entries.filter(entry => entry.isIntersecting).map(entry => keys.get(entry.target)!);
      if (shown.length) onShown(shown.filter(item => item.kind === 'sections').map(item => item.key), shown.filter(item => item.kind === 'steps').map(item => item.key));
    });
    for (const element of keys.keys()) observer.observe(element);
    return () => observer.disconnect();
  }, [workId, idsKey, stepsKey]);
}

/** `drawsSections`: the page shows the plan in Markdown, its sections drawn by the reader (not a README or another file). */
export function usePlanSeen(work: Work, snapshot: Snapshot, drawsSections: boolean): PlanChanges | null {
  const { projectId } = useWindow();
  const record = useSeenRecord(projectId);
  const subjects = useRef(snapshot.work);
  subjects.current = snapshot.work;
  // The visit, in a ref so each event steps from the one before; mirrored in state to draw its marks.
  const current = useRef<PlanVisit | null>(null);
  const [visit, setVisit] = useState<PlanVisit | null>(null);
  const apply = ({ visit: next, remember }: VisitStep) => {
    current.current = next;
    setVisit(next);
    if (remember) rememberWork(projectId, next.workId, remember, subjects.current.map(workSubject));
  };
  // What happens on the page, to the visit of the work item it shows.
  const dispatch = (event: PlanVisitEvent) => { if (current.current?.workId === work.id) apply(visitStep(current.current, event)); };
  const steps = work.progress?.steps ?? [];
  const stepsKey = steps.map(step => step.status + ':' + step.title).join('\n');
  // The sections the reader drew, by work item: it may draw them before the record is read.
  const drawn = useRef<{ workId: string; sections: Record<string, string> } | null>(null);
  // Closed work is never marked, and the hub forgets it: its plan is read without being remembered.
  const loaded = record !== undefined && work.location !== 'archived';
  // Opened: once the record is read, a visit per work item shown.
  useEffect(() => {
    if (!loaded || current.current?.workId === work.id) return;
    apply(openVisit(record, work.id, drawn.current?.workId === work.id ? drawn.current.sections : null, steps, new Date().toISOString(), drawsSections));
  }, [loaded, work.id, record]);
  const open = visit?.workId === work.id && loaded ? visit : null;
  // Left: for another page or work item, or as the window closes or reloads (which leave no page to unmount).
  useEffect(() => {
    if (!open) return;
    const leave = () => dispatch({ type: 'leave', at: new Date().toISOString() });
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
      // Over: coming back is another visit.
      current.current = null;
      setVisit(null);
    };
  }, [open?.workId]);
  useEffect(() => { dispatch({ type: 'steps', steps, at: new Date().toISOString() }); }, [stepsKey]);
  useOnScreen(open?.workId ?? null, open?.sections ? Object.keys(open.sections) : [], stepsKey,
    (sections, steps) => dispatch({ type: 'shown', sections, steps, at: new Date().toISOString() }));
  const onDigests = useCallback((sections: Record<string, string>) => {
    drawn.current = { workId: work.id, sections };
    if (current.current?.workId === work.id) dispatch({ type: 'drawn', sections, at: new Date().toISOString() });
  }, [work.id]);
  const marks = useMemo(() => open && visitMarks(open), [open?.before, open?.sections, open?.steps]);
  if (!open || !marks) return null;
  return { ...marks, onDigests, markRead: () => dispatch({ type: 'markRead', at: new Date().toISOString() }) };
}
