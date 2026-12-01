import { stepCounts } from '@envsemble/coord/planning/ledger';
import type { Document, LedgerStep, Work } from '../types';

export const planDocument = (work: Work): Document | undefined => work.documents.find(file => file.path === work.currentPlan);

/** What a work item's page reads: its plan, else its README, else its first document other than its ledger. */
export function defaultDocument(work: Work): Document | undefined {
  return planDocument(work)
    ?? work.documents.find(file => file.name.toLowerCase() === 'readme.md')
    ?? work.documents.find(file => file.path !== work.ledger);
}

export type StepPhase = 'planning' | 'proposed' | 'implementation';
/**
 * A ledger step's phase: planning or proposed as its header says, else implementation (as every
 * step was before ledgers had planning steps).
 */
export const stepPhase = (step: LedgerStep): StepPhase => step.phase === 'planning' || step.phase === 'proposed' ? step.phase : 'implementation';

/**
 * Whether anyone has started a work item: it is closed, an agent has reported on it, it declares
 * whose turn it is, its implementation is under way, or a step of it is done. A plan made ahead (a
 * part waiting for the one before it, a draft or accepted plan nobody has picked up) has not: it has
 * no date on the roadmap yet, and no step of it is under way.
 */
export function hasStarted(work: Pick<Work, 'location' | 'statistics' | 'state' | 'implementation' | 'progress'>): boolean {
  if (work.location === 'archived' || work.statistics?.firstReport || work.state) return true;
  if (work.implementation !== 'not_started') return true;
  return stepCounts(work.progress?.steps ?? []).done > 0;
}

