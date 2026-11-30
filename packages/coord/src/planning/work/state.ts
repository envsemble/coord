// A work item's state, as its agents declare it in the plan's header: whose turn it is, and what
// for. Coord never guesses it and never changes it on its own; the tools set it as they change the
// work (created: planning with a planning stage, working without; started or reopened: working;
// accepted or closed: none), and agents set it at each start and handoff with the `state` tool.
//
//   state: your_turn
//   state_note: "Merge envsemble/coord#35"
//   state_since: "2026-11-14T10:20:00.000Z"
//
// An ask that waits on the user at a slate names it (its folder's name in the work item), so the
// app offers the slate with the note; any later state clears it:
//
//   state: your_turn
//   state_note: "Pick how a customer chooses a saved card"
//   state_slate: card-picker
import type { StateKind, WorkState } from '../types.ts';

export const stateKinds: readonly StateKind[] = ['planning', 'working', 'waiting', 'your_turn', 'blocked'];
/** The kinds whose note says what for: what the user is to do, what the work waits on, why it is blocked. */
export const stateNeedsNote: ReadonlySet<StateKind> = new Set(['your_turn', 'waiting', 'blocked']);
export const stateNoteLimit = 300;
export const stateFields = ['state', 'state_note', 'state_since', 'state_slate'] as const;
/** A slate's name, as `state_slate` gives it: its folder's name, one segment. */
export const slateName = /^(?!\.)[^/\\:*?"<>|\r\n]{1,100}$/;
const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

export const isStateKind = (value: unknown): value is StateKind => typeof value === 'string' && (stateKinds as readonly string[]).includes(value);

/** The state a plan's header declares, or null when it declares none (or one that does not read). */
export function stateOf(metadata: Record<string, unknown>): WorkState | null {
  if (!isStateKind(metadata.state)) return null;
  const note = typeof metadata.state_note === 'string' && metadata.state_note.trim() ? metadata.state_note.trim() : null;
  const since = typeof metadata.state_since === 'string' && isoTime.test(metadata.state_since) && !Number.isNaN(Date.parse(metadata.state_since)) ? metadata.state_since : null;
  // Only an ask waits on the user at a slate.
  const slate = metadata.state === 'your_turn' && typeof metadata.state_slate === 'string' && slateName.test(metadata.state_slate.trim()) ? metadata.state_slate.trim() : null;
  return { kind: metadata.state, note, since, ...slate && { slate } };
}

/** What is wrong with a plan header's state fields, for `coord check`. */
export function stateProblems(metadata: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const { state, state_note: note, state_since: since, state_slate: slate } = metadata;
  if (state !== undefined && state !== null && !isStateKind(state)) problems.push('state must be one of ' + stateKinds.join(', ') + ', or null');
  if (note !== undefined && note !== null && (typeof note !== 'string' || /[\r\n]/.test(note) || note.length > stateNoteLimit)) problems.push(`state_note must be one line of at most ${stateNoteLimit} characters, or null`);
  if (since !== undefined && since !== null && (typeof since !== 'string' || !isoTime.test(since) || Number.isNaN(Date.parse(since)))) problems.push('state_since must be an ISO time string, such as "2026-11-14T10:20:00Z", or null');
  if (isStateKind(state) && stateNeedsNote.has(state) && (typeof note !== 'string' || !note.trim())) problems.push(`state ${state} needs a state_note saying what for`);
  if (slate !== undefined && slate !== null) {
    if (typeof slate !== 'string' || !slateName.test(slate)) problems.push('state_slate must be the name of a slate of the work item (its folder in slates/), or null');
    else if (state !== 'your_turn') problems.push('state_slate goes only with state your_turn: the slate the user is asked to look at');
  }
  return problems;
}
