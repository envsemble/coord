// Whether anyone has started a work item: one rule for the project list (the hub's rows), the plan
// page and the roadmap, so a draft nobody has picked up reads as not started on all three. The host
// applies it to the project list (`ProjectWork.started`); the app window to a work item it reads
// (`workStarted`). No imports but the ledger's: the app window uses this module too.
import type { Work } from '../types.ts';
import { stepCounts } from './ledger.ts';

/** What says a work item has started, as both the project list and the plan page can tell it. */
export interface StartFacts {
  /** It is closed (in `archive/`). */
  closed: boolean;
  /** An agent has reported on it. */
  reported: boolean;
  /** Its plan declares whose turn it is (its `state`). */
  declared: boolean;
  /** Its plan's `implementation_status`, `unknown` when it cannot be read. */
  implementation: string;
  /** Its ledger's steps done (proposed steps not counted). */
  stepsDone: number;
}

/**
 * Whether anyone has started a work item: it is closed, an agent has reported on it, it declares
 * whose turn it is, its implementation is under way (or cannot be read), or a step of it is done. A
 * plan made ahead (a part waiting for the one before it, a draft or accepted plan nobody has picked
 * up) has not: it has no date on the roadmap yet, and no step of it is under way.
 */
export const hasStarted = (facts: StartFacts): boolean =>
  facts.closed || facts.reported || facts.declared || facts.implementation !== 'not_started' || facts.stepsDone > 0;

/** Whether anyone has started a work item as the plan page reads it (see hasStarted). */
export const workStarted = (work: Pick<Work, 'location' | 'statistics' | 'state' | 'implementation' | 'progress'>): boolean => hasStarted({
  closed: work.location === 'archived', reported: Boolean(work.statistics?.reports), declared: Boolean(work.state),
  implementation: work.implementation, stepsDone: stepCounts(work.progress?.steps ?? []).done,
});
