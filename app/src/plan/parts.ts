// A work item's parts as its plan page shows them: in their numbers' order, the one open among them,
// the part after it, and what each says of itself on its node (its status and how far its steps are).
import { stepCounts } from '@envsemble/coord/planning/ledger';
import { parseWorkId } from '@envsemble/coord/planning/ids';
import type { StepCounts } from '@envsemble/coord/planning/types';
import type { Snapshot, Work } from '../types';
import { statusOf, type StatusLook } from './status';
import { shownSteps, stepPhase } from './work';

/** The first part of the work item a part belongs to, when the work item has several: it knows the others. */
export function partsGroup(work: Work | null, snapshot: Pick<Snapshot, 'work'>): Work | null {
  if (!work) return null;
  if (work.parts?.length) return work;
  return work.partOf ? snapshot.work.find(item => item.id === work.partOf && item.parts?.length) ?? null : null;
}

/** A part in its work item: its ID, its number (1 for the first) and its work, or null when the project does not have it. */
export interface Part { id: string; number: number; work: Work | null }
/** A work item of several parts: its first part (`whole`, which stands for it), every part in order, and where the one open is among them. */
export interface Parts { whole: Work; parts: Part[]; open: number }

/** The parts of the work item `work` is a part of, the open one marked; null for work of one part. */
export function workParts(work: Work, snapshot: Pick<Snapshot, 'work'>): Parts | null {
  const whole = partsGroup(work, snapshot);
  if (!whole) return null;
  const known = new Map(snapshot.work.map(item => [item.id, item]));
  const parts = [whole.id, ...whole.parts ?? []].map((id, at): Part => ({ id, number: parseWorkId(id)?.part ?? at + 1, work: known.get(id) ?? null }));
  const open = parts.findIndex(part => part.id === work.id);
  return parts.length > 1 && open >= 0 ? { whole, parts, open } : null;
}

/** The part after the open one, which the end of its plan offers; none after the last, or when the project does not have it. */
export function nextPart({ parts, open }: Parts): Part | null {
  const next = parts[open + 1];
  return next?.work ? next : null;
}

/** What a work item's node says of it: its status, and its steps (done, in progress and in all, the planning steps among them), when it has any. */
export interface NodeFacts { status: StatusLook; counts: StepCounts | null; planning: { done: number; doing: number } }
export function nodeFacts(work: Work): NodeFacts {
  const steps = shownSteps(work);
  const counts = stepCounts(steps);
  const planning = stepCounts(steps.filter(step => stepPhase(step) === 'planning'));
  return { status: statusOf(work), counts: counts.total ? counts : null, planning: { done: planning.done, doing: planning.doing } };
}
