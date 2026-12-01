import { workStarted } from '@envsemble/coord/planning/started';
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
 * A work item's steps as the app shows them: on work nobody has started, a step written as under way
 * (a new draft's first, from the moment it is made) is still to do, so its bar, its steps and the
 * roadmap agree that nothing has begun.
 */
export function shownSteps(work: Pick<Work, 'location' | 'statistics' | 'state' | 'implementation' | 'progress'>): LedgerStep[] {
  const steps = work.progress?.steps ?? [];
  return workStarted(work) || !steps.some(step => step.status === 'doing') ? steps : steps.map(step => step.status === 'doing' ? { ...step, status: 'todo' } : step);
}
