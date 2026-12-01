// A work item's parts as its page shows them: in their numbers' order, the one open among them, the
// part its status line speaks for, the parts unfolded at first, and what each says of itself (its
// status and how far its steps are).
import { stepCounts } from '@envsemble/coord/planning/ledger';
import { parseWorkId } from '@envsemble/coord/planning/ids';
import type { StepCounts } from '@envsemble/coord/planning/types';
import type { Snapshot, Work } from '../types';
import { statusOf, type StatusKey, type StatusLook } from './status';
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

/** How much a part needs the person, most first: the status line speaks for the part that needs them most. */
const urgency: StatusKey[] = ['your_turn', 'blocked', 'working', 'planning', 'waiting'];

/** Statuses of work that has ended. */
const closed: StatusKey[] = ['complete', 'partial', 'superseded', 'abandoned'];

/**
 * The part the work item's status line speaks for: the one that needs the person most (their turn,
 * then blocked, working, planning, waiting), the latest to get there first; with none of them, the
 * first part that has not ended; with every part ended, the part open.
 */
export function leadPart({ parts, open }: Parts): Work {
  const known = parts.flatMap(part => part.work ? [part.work] : []);
  const ranked = known.map(work => ({ work, rank: urgency.indexOf(statusOf(work).key) })).filter(item => item.rank >= 0);
  ranked.sort((a, b) => a.rank - b.rank || (b.work.state?.since ?? '').localeCompare(a.work.state?.since ?? ''));
  return ranked[0]?.work ?? known.find(work => !closed.includes(statusOf(work).key)) ?? parts[open].work!;
}

/**
 * The parts whose plan and ledger are unfolded when the page opens: those with steps left; with none
 * left anywhere, the part the status line speaks for; and the part opened, unless it is the whole
 * (the work item opened as a whole).
 */
export function unfoldedParts(parts: Parts): Set<string> {
  const busy = parts.parts.filter(part => part.work && shownSteps(part.work).some(step => step.status !== 'done')).map(part => part.id);
  const unfolded = new Set(busy.length ? busy : [leadPart(parts).id]);
  if (parts.open > 0) unfolded.add(parts.parts[parts.open].id);
  return unfolded;
}

/** What a work item's node says of it: its status, and its steps (done, in progress and in all, the planning steps among them), when it has any. */
export interface NodeFacts { status: StatusLook; counts: StepCounts | null; planning: { done: number; doing: number } }
export function nodeFacts(work: Work): NodeFacts {
  const steps = shownSteps(work);
  const counts = stepCounts(steps);
  const planning = stepCounts(steps.filter(step => stepPhase(step) === 'planning'));
  return { status: statusOf(work), counts: counts.total ? counts : null, planning: { done: planning.done, doing: planning.doing } };
}
