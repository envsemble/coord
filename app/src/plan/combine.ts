// A work item of several parts read as one: its parts' statistics, timelines and sessions put
// together, for its plan page (one Sessions and one Statistics for all the parts) and its statistics
// page (one timeline of every part's agents). Pure, so it is unit-tested.
import type { ModelShare, StageStatistics, TokenKinds } from '@envsemble/coord/planning/types';
import type { Work, WorkSession, WorkStatistics, WorkTimeline } from '../types';
import { noDesign } from '@envsemble/coord/planning/ledger';

type Interval = readonly [number, number];

/** The time the intervals cover, overlaps counted once. */
export function unionMs(intervals: readonly Interval[]): number {
  let total = 0, end = -Infinity;
  for (const [from, to] of [...intervals].sort((a, b) => a[0] - b[0])) {
    if (to <= end) continue;
    total += to - Math.max(from, end);
    end = to;
  }
  return total;
}

/** A sum of figures any of which may be unknown (null): unknown only when all are. */
const sumKnown = (values: (number | null)[]) => values.some(value => value !== null) ? values.reduce<number>((total, value) => total + (value ?? 0), 0) : null;
function sumKinds(kinds: (TokenKinds | null)[]): TokenKinds | null {
  const known = kinds.filter((kind): kind is TokenKinds => kind !== null);
  return known.length ? known.reduce((total, kind) => ({ input: total.input + kind.input, cacheRead: total.cacheRead + kind.cacheRead, cacheWrite: total.cacheWrite + kind.cacheWrite, output: total.output + kind.output })) : null;
}
const sumStage = (stages: StageStatistics[]): StageStatistics => ({
  reports: stages.reduce((total, stage) => total + stage.reports, 0), agentMs: stages.reduce((total, stage) => total + stage.agentMs, 0),
  tokens: sumKnown(stages.map(stage => stage.tokens)), tokenKinds: sumKinds(stages.map(stage => stage.tokenKinds)),
});
const earliest = (times: (string | null)[]) => times.filter((time): time is string => Boolean(time)).sort()[0] ?? null;
const latest = (times: (string | null)[]) => times.filter((time): time is string => Boolean(time)).sort().at(-1) ?? null;

/** Each model's share of all the parts: its time, tokens and efforts added up, most agent time first. */
function combineModels(models: ModelShare[]): ModelShare[] {
  const byModel = new Map<string, ModelShare[]>();
  for (const model of models) byModel.set(model.model, [...byModel.get(model.model) ?? [], model]);
  return [...byModel.entries()].map(([model, shares]): ModelShare => {
    const efforts = new Map<string, { effort: string; agentMs: number; tokens: number | null }>();
    for (const effort of shares.flatMap(share => share.efforts)) {
      const had = efforts.get(effort.effort);
      efforts.set(effort.effort, had ? { effort: effort.effort, agentMs: had.agentMs + effort.agentMs, tokens: sumKnown([had.tokens, effort.tokens]) } : { ...effort });
    }
    return {
      model, reports: shares.reduce((total, share) => total + share.reports, 0), sessions: shares.reduce((total, share) => total + share.sessions, 0),
      agentMs: shares.reduce((total, share) => total + share.agentMs, 0), tokens: sumKnown(shares.map(share => share.tokens)), tokenKinds: sumKinds(shares.map(share => share.tokenKinds)),
      efforts: [...efforts.values()].sort((a, b) => b.agentMs - a.agentMs),
    };
  }).sort((a, b) => b.agentMs - a.agentMs || (b.tokens ?? 0) - (a.tokens ?? 0) || b.reports - a.reports);
}

/**
 * The parts' statistics as one: their reports, time and tokens added up, their models merged, the
 * primary model the one with most agent time across them. `activeMs` adds the parts' up, so it counts
 * twice the time parts were worked on at once; where the timeline is known, `activeFromTimeline` says
 * it right. Null when no part has statistics; a part's own when only one does.
 */
export function combineStatistics(list: readonly (WorkStatistics | null | undefined)[]): WorkStatistics | null {
  const known = list.filter((statistics): statistics is WorkStatistics => Boolean(statistics));
  if (known.length <= 1) return known[0] ?? null;
  const models = combineModels(known.flatMap(statistics => statistics.models));
  const primary = models[0] ?? null;
  const add = (pick: (statistics: WorkStatistics) => number) => known.reduce((total, statistics) => total + pick(statistics), 0);
  return {
    reports: add(statistics => statistics.reports), models,
    primaryModel: primary?.model ?? null, primaryEffort: primary?.efforts[0]?.effort ?? null,
    tokens: sumKnown(known.map(statistics => statistics.tokens)), tokenKinds: sumKinds(known.map(statistics => statistics.tokenKinds)),
    agentMs: add(statistics => statistics.agentMs), activeMs: add(statistics => statistics.activeMs), unmergedMs: add(statistics => statistics.unmergedMs),
    agents: known.flatMap(statistics => statistics.agents).sort((a, b) => b.agentMs - a.agentMs),
    measuredMs: add(statistics => statistics.measuredMs), estimatedMs: add(statistics => statistics.estimatedMs), measuredReports: add(statistics => statistics.measuredReports),
    stages: { planning: sumStage(known.map(statistics => statistics.stages.planning)), implementation: sumStage(known.map(statistics => statistics.stages.implementation)) },
    subagents: { count: add(statistics => statistics.subagents.count), agentMs: add(statistics => statistics.subagents.agentMs) },
    firstReport: earliest(known.map(statistics => statistics.firstReport)), lastReport: latest(known.map(statistics => statistics.lastReport)),
    planRevisions: sumKnown(known.map(statistics => statistics.planRevisions)),
  };
}

type Lane = WorkTimeline['lanes'][number];
const intervals = (stretches: readonly [string, string][]): Interval[] => stretches.map(([from, to]) => [Date.parse(from), Date.parse(to)]);
const firstOf = (lane: Lane) => Math.min(...[...lane.working, ...lane.waiting].map(([from]) => Date.parse(from)));

/**
 * The time at least one agent worked on all the parts: the union of their lanes' working stretches,
 * and the time of reports without stretches (`unmergedMs`) added as is, as the host counts a part's.
 */
export function activeFromTimeline(timeline: WorkTimeline, unmergedMs: number): number {
  return unionMs(timeline.lanes.flatMap(lane => intervals(lane.working))) + unmergedMs;
}

/**
 * When the parts were planned and implemented, as one: the time any part was being planned (from
 * its creation to its acceptance, or its end or now without one) and the time any was being implemented (from its acceptance, or
 * creation for work with no planning stage, to its completion or now), parts at once counted once.
 */
export function stageSpans(works: readonly Pick<Work, 'created' | 'accepted' | 'completed' | 'design'>[], now = Date.now()): { plannedMs: number | null; implementingMs: number | null } {
  const at = (time: string | null | undefined) => time ? Date.parse(time) : NaN;
  const planned: Interval[] = [], implementing: Interval[] = [];
  for (const work of works) {
    const unplanned = work.design === noDesign, began = at(unplanned ? work.created : work.accepted);
    // Planned from its creation until it was accepted, or ended, or now while it is still planned, as the host counts a part's.
    const decided = [at(work.accepted), at(work.completed)].find(Number.isFinite) ?? now;
    if (!unplanned && Number.isFinite(at(work.created))) planned.push([at(work.created), decided]);
    if (Number.isFinite(began)) implementing.push([began, Number.isFinite(at(work.completed)) ? at(work.completed) : now]);
  }
  return { plannedMs: planned.length ? unionMs(planned) : null, implementingMs: implementing.length ? unionMs(implementing) : null };
}

/** A stretch of a lane, with the work item (part) it was on. */
type Tagged = { from: string; to: string; part: string };
/**
 * Stretches in order, those of one part that overlap or touch made one (its reports may cover the
 * same time twice); stretches of different parts stay apart, each with its part.
 */
function coalesce(stretches: readonly Tagged[]): Tagged[] {
  const merged: Tagged[] = [];
  for (const stretch of [...stretches].sort((a, b) => Date.parse(a.from) - Date.parse(b.from))) {
    const last = [...merged].reverse().find(item => item.part === stretch.part);
    if (last && Date.parse(stretch.from) <= Date.parse(last.to)) { if (Date.parse(stretch.to) > Date.parse(last.to)) last.to = stretch.to; }
    else merged.push({ ...stretch });
  }
  return merged;
}
const tag = (stretches: readonly [string, string][], part: string): Tagged[] => stretches.map(([from, to]) => ({ from, to, part }));
/** A lane of the parts' timeline: its stretches, and each one's part (`parts`, side by side with them). */
export type PartsLane = Lane & { parts: { working: string[]; waiting: string[] } };

/**
 * Lanes in the order a chart draws them: sessions in the order they began, each one's subagents
 * right under it, whenever they began; subagents whose session has no lane of its own come last,
 * each session's together.
 */
export function groupLanes<T extends Lane>(lanes: readonly T[]): T[] {
  const all = [...lanes].sort((a, b) => firstOf(a) - firstOf(b));
  const ordered = all.filter(lane => !lane.subagent).flatMap(session => [session, ...all.filter(lane => lane.subagent && lane.session === session.session)]);
  const orphans = all.filter(lane => !ordered.includes(lane));
  ordered.push(...orphans.filter((lane, index) => orphans.findIndex(other => other.session === lane.session) === index).flatMap(first => orphans.filter(lane => lane.session === first.session)));
  return ordered;
}

/**
 * The parts' timelines as one: a lane per session and per subagent however many parts they worked
 * on, their stretches together, each with its part (`works`, the work item of each timeline in
 * `list`), a part's overlaps made one; grouped as a chart draws them (groupLanes). The time waited
 * for the person counts waits at once once. The timeline of one work item (`own`) keeps its own
 * figures; one read of several takes their spans.
 */
export function combineTimelines(list: readonly WorkTimeline[], spans: { plannedMs: number | null; implementingMs: number | null }, own = list.length === 1, works: readonly string[] = []): Omit<WorkTimeline, 'lanes'> & { lanes: PartsLane[] } {
  const lanes = new Map<string, Lane & { tagged: { working: Tagged[]; waiting: Tagged[] } }>();
  list.forEach((timeline, index) => {
    const part = works[index] ?? '';
    for (const lane of timeline.lanes) {
      const key = lane.session + '\n' + (lane.subagent ?? ''), had = lanes.get(key);
      const working = tag(lane.working, part), waiting = tag(lane.waiting, part);
      lanes.set(key, had
        ? { ...had, model: had.model ?? lane.model, effort: had.effort ?? lane.effort, tagged: { working: [...had.tagged.working, ...working], waiting: [...had.tagged.waiting, ...waiting] } }
        : { ...lane, tagged: { working, waiting } });
    }
  });
  const merged = [...lanes.values()].map(({ tagged, ...lane }): PartsLane => {
    const working = coalesce(tagged.working), waiting = coalesce(tagged.waiting);
    return { ...lane, working: working.map(item => [item.from, item.to]), waiting: waiting.map(item => [item.from, item.to]), parts: { working: working.map(item => item.part), waiting: waiting.map(item => item.part) } };
  });
  const ordered = groupLanes(merged);
  if (list.length === 1) return { ...list[0], ...own ? {} : spans, lanes: ordered };
  return { ...spans, waitedMs: unionMs(ordered.flatMap(lane => intervals(lane.waiting))), lanes: ordered };
}

const sessionStates: WorkSession['state'][] = ['working', 'waiting', 'idle', 'ended'];
/**
 * The parts' sessions as one list, the latest first: a session that worked on several parts once,
 * its agent time added up and its state the liveliest it has on any.
 */
export function combineSessions(lists: readonly WorkSession[][]): WorkSession[] {
  if (lists.length === 1) return lists[0];
  const sessions = new Map<string, WorkSession>();
  for (const session of lists.flat()) {
    const had = sessions.get(session.session);
    if (!had) { sessions.set(session.session, session); continue; }
    const newer = session.lastSeen > had.lastSeen ? session : had;
    sessions.set(session.session, {
      ...newer, agentMs: had.agentMs + session.agentMs, startedAt: had.startedAt < session.startedAt ? had.startedAt : session.startedAt,
      state: sessionStates[Math.min(sessionStates.indexOf(had.state), sessionStates.indexOf(session.state))],
    });
  }
  return [...sessions.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}
