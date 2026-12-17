// A project's roadmap: all its work in the order it happened, as a graph that reads top to bottom.
// Each work item is a node placed at the time its work started; a work item's parts are joined in
// their order, and each handoff (`continues`) joins the work to the work that continues it. The other
// end of a handoff in another project is a node of its own that names that project's work; a part the
// project does not have is one too. Work with no edge still shows, unconnected, at its time.
//
// The layout is small and deterministic, in four steps: the graph (`graph`), the order of its nodes
// (`order`), their lanes and places (`place`), and the time line's dates (`dates`). The nodes are
// taken in time order and packed into lanes, side by side: a node goes on down the lane of the work
// it follows (so a chain or a work item's parts stay in one lane), anything else into the first free
// lane at its time.
//
// Time runs down the page, oldest at the top. The time line is cut into weeks, each as long as the
// work that started in it needs: a day takes a day's length where time runs evenly, and where a node
// going on in its lane would overlap the node above it, time stretches there, for every lane, so
// every node stands in the week it started, in the order it started. A week holds its nodes whole: it
// ends below the last of them, so the page can set a week's date beside where it starts and a line
// for today across the lanes, and neither ever runs beside or through work of another week. The
// dated part ends with today. Work nobody has started yet has no date to stand at: it goes below
// today, in a part of its own ("Not started"), in the order it is to be done. Pure, so it is
// unit-tested; RoadmapPage draws it, and routes.ts draws its edges.
import type { HandoffLink } from '@envsemble/coord/planning/types';
import type { Work } from '../types';
import { workStarted } from '@envsemble/coord/planning/started';

/** Which work the roadmap shows: all of it (the default, so the history shows), the open or the closed. */
export type RoadmapShow = 'all' | 'open' | 'closed';

/**
 * A node: a work item of the project (`work`), the other end of a handoff in another project
 * (`elsewhere`, with its `link`), or a part of a work item the project does not have (`missing`).
 */
export interface RoadmapNode {
  key: string;
  kind: 'work' | 'elsewhere' | 'missing';
  /** The work ID it stands for, and the project of its work (null for the other end of a handoff, which its link names). */
  workId: string; projectId: string | null;
  work: Work | null;
  link: HandoffLink | null;
  /** When its work started and last moved (epoch ms); null for a node of no work of this project, and for work not started. */
  start: number | null; end: number | null;
  /** Closed work: in the archive. */
  closed: boolean;
  /** It stands below today, with the work not started yet. */
  later: boolean;
  /** Its lane, from 0 at the left, and its place down the time line (from `origin`, in the options' unit). */
  lane: number; y: number;
}
/** An edge: a part to the next part, or a handoff from work to the work that continues it. */
export interface RoadmapEdge { from: string; to: string; kind: 'part' | 'handoff' }
export interface Roadmap {
  /** In time order: the order the work started, a node after the work it follows, the work not started last. */
  nodes: RoadmapNode[];
  edges: RoadmapEdge[];
  lanes: number;
  /** The start of the time line (local midnight of a Monday, epoch ms), and its length. */
  origin: number; height: number;
  /** The time line's weeks (from Mondays) and months (from their first days), up to today: their place and their start. */
  weeks: { y: number; at: number }[];
  months: { y: number; at: number }[];
  /** Where today begins on the time line: below all the work of the days before, above today's. */
  today: number;
  /** Where the part of the work not started yet begins, below today's (its nodes a gap below it); null when there is none. */
  later: number | null;
  /** The work items in each state, whatever is shown: for the filter's counts. */
  counts: Record<RoadmapShow, number>;
  /** The time line itself: times and where they fall (`timeY` and `yTime` read it), and a day's length where time runs evenly. */
  line: { knots: { time: number; y: number }[]; dayHeight: number };
}
export interface RoadmapOptions {
  show?: RoadmapShow;
  now?: number;
  /**
   * The time line's measures, in any unit (the view's pixels): the length of a day where time runs
   * evenly, a node's height, the least gap between two nodes in a lane, and the least length of a
   * week (or of today), room for its date.
   */
  dayHeight?: number; nodeHeight?: number; gap?: number; week?: number;
  /**
   * The lanes to fill before time stretches instead: past them, work that finds no free lane goes
   * into the lane that frees first, time stretching there to make room, so the roadmap grows down,
   * along time, rather than wider than its window. Unbounded by default.
   */
  lanes?: number;
}

const day = 86_400_000;

/** A time as plans and reports write it (a date, noon local time, or an ISO time); null for none. */
export function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value.length === 10 ? value + 'T12:00:00' : value);
  return Number.isFinite(time) ? time : null;
}
const midnight = (time: number) => { const date = new Date(time); date.setHours(0, 0, 0, 0); return date.getTime(); };
/** The Monday on or before a time, at midnight. */
function weekStart(time: number) {
  const date = new Date(midnight(time));
  date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  return date.getTime();
}
const addDays = (time: number, days: number) => { const date = new Date(time); date.setDate(date.getDate() + days); return date.getTime(); };

/**
 * When a work item was worked on: from its first agent report (else when it was made, accepted or
 * changed) to the last thing that moved it (a report, its completion, a change of its plan or state).
 */
export function workedOn(work: Pick<Work, 'created' | 'accepted' | 'updated' | 'completed' | 'statistics' | 'state'>): { start: number; end: number } | null {
  const start = parseTime(work.statistics?.firstReport) ?? parseTime(work.created) ?? parseTime(work.accepted) ?? parseTime(work.updated) ?? parseTime(work.completed);
  if (start === null) return null;
  const later = [work.statistics?.lastReport, work.completed, work.updated, work.state?.since].map(parseTime).filter((time): time is number => time !== null);
  return { start, end: Math.max(start, ...later) };
}

/** A node as it is being laid out: what it follows and what follows it, and where it sorts in time. */
interface Draft extends RoadmapNode {
  preds: string[]; succs: string[];
  /** A node drawn just before or after another (`anchor`): the other end of a handoff, a missing part. */
  anchor: { key: string; side: -1 | 1 } | null;
  time: number;
}
/** The graph of the work shown: its nodes by key, and its edges. */
interface Graph { drafts: Map<string, Draft>; edges: RoadmapEdge[] }

/** The work of one project of a roadmap. */
export interface RoadmapSource { projectId: string; work: readonly Work[] }
/** A work item's node's key: its ID, after its project's ID on a roadmap of several projects. */
export const workKey = (projectId: string | null | undefined, workId: string) => projectId ? projectId + '/' + workId : workId;

/**
 * The nodes and edges of the work shown, and the counts for the filter. A node's key is its work's ID;
 * on a roadmap of several projects (`several`), its project's ID and its work's (`project/work-0001`),
 * so their work stays apart, and a handoff between two of them is a line between their nodes.
 */
function graph(sources: readonly RoadmapSource[], several: boolean, show: RoadmapShow, now: number): Graph & { counts: Roadmap['counts'] } {
  const keyOf = (projectId: string, workId: string) => workKey(several ? projectId : null, workId);
  const loaded = new Set(sources.map(source => source.projectId));
  const work = sources.flatMap(source => source.work.map(item => ({ item, projectId: source.projectId, key: keyOf(source.projectId, item.id) })));
  const known = new Map(work.map(entry => [entry.key, entry]));
  const isClosed = (item: Work) => item.location === 'archived';
  const counts = { all: work.length, open: work.filter(entry => !isClosed(entry.item)).length, closed: work.filter(entry => isClosed(entry.item)).length };
  const shown = (item: Work) => show === 'all' || (show === 'closed') === isClosed(item);

  const drafts = new Map<string, Draft>();
  const edges: RoadmapEdge[] = [];
  const add = (node: Omit<Draft, 'preds' | 'succs' | 'time' | 'lane' | 'y' | 'later'>) => {
    drafts.set(node.key, { ...node, preds: [], succs: [], time: 0, lane: 0, y: 0, later: false });
  };
  const join = (from: string, to: string, kind: RoadmapEdge['kind']) => {
    if (from === to || edges.some(edge => edge.from === from && edge.to === to)) return;
    edges.push({ from, to, kind });
    drafts.get(from)!.succs.push(to);
    drafts.get(to)!.preds.push(from);
  };

  // The projects' work: each item shown, placed at when its work started (never later than now).
  for (const { item, projectId, key } of work) {
    if (!shown(item)) continue;
    const when = workedOn(item);
    add({ key, kind: 'work', workId: item.id, projectId, work: item, link: null, start: Math.min(when?.start ?? now, now), end: Math.min(when?.end ?? now, now), closed: isClosed(item), anchor: null });
  }
  // A work item's parts in their order; a part its project does not have is drawn after the part before it.
  for (const { item, projectId } of work) {
    if (!item.parts?.length) continue;
    let previous: string | null = null;
    for (const id of [item.id, ...item.parts]) {
      const key = keyOf(projectId, id), part = known.get(key);
      if (part && !drafts.has(key)) { previous = null; continue; }
      if (!part) {
        if (previous === null) continue;
        add({ key: 'missing:' + key, kind: 'missing', workId: id, projectId, work: null, link: null, start: null, end: null, closed: false, anchor: { key: previous, side: 1 } });
        join(previous, 'missing:' + key, 'part');
        previous = 'missing:' + key;
        continue;
      }
      if (previous) join(previous, key, 'part');
      previous = key;
    }
  }
  // Handoffs: from the work continued to the work continuing it. Between the projects shown each is
  // found on either end; a handoff with the work of a project not shown, on the end that is.
  const elsewhere = (link: HandoffLink, anchor: string, side: -1 | 1) => {
    const key = 'elsewhere:' + (link.projectId ?? link.project) + ':' + link.workId;
    if (!drafts.has(key)) add({ key, kind: 'elsewhere', workId: link.workId, projectId: null, work: null, link, start: null, end: null, closed: link.state === 'closed', anchor: { key: anchor, side } });
    return key;
  };
  const within = (link: HandoffLink) => link.projectId !== null && loaded.has(link.projectId);
  for (const { item, key } of work) {
    if (!drafts.has(key)) continue;
    for (const link of item.continues ?? []) {
      if (!within(link)) join(elsewhere(link, key, -1), key, 'handoff');
      else if (drafts.has(keyOf(link.projectId!, link.workId))) join(keyOf(link.projectId!, link.workId), key, 'handoff');
    }
    for (const link of item.continuedIn ?? []) {
      if (!within(link)) join(key, elsewhere(link, key, 1), 'handoff');
      else if (drafts.has(keyOf(link.projectId!, link.workId))) join(key, keyOf(link.projectId!, link.workId), 'handoff');
    }
  }
  return { drafts, edges, counts };
}

/**
 * The nodes in the order they are placed: when each started, but never before the work it follows
 * (a loop is cut where it closes), a node drawn beside another next to it; then the work not started
 * yet, in the order it is to be done. Work not started goes after today only when everything after
 * it has not started either: a plan nobody picked up that work already went on from stays at its time.
 */
function order({ drafts }: Graph): Draft[] {
  const later = new Set([...drafts.values()].filter(draft => draft.work && !workStarted(draft.work)).map(draft => draft.key));
  for (const draft of drafts.values()) if (draft.anchor && later.has(draft.anchor.key)) later.add(draft.key);
  const beside = (key: string) => [...drafts.values()].filter(draft => draft.anchor?.key === key).map(draft => draft.key);
  for (let changed = true; changed;) {
    changed = false;
    for (const key of later) {
      const draft = drafts.get(key)!;
      const stays = draft.succs.every(next => later.has(next)) && (!draft.anchor || later.has(draft.anchor.key)) && beside(key).every(next => later.has(next));
      if (!stays) { later.delete(key); changed = true; }
    }
  }
  for (const key of later) { const draft = drafts.get(key)!; draft.later = true; draft.start = draft.end = null; }

  const placing = new Set<string>();
  const timeOf = (draft: Draft): number => {
    if (draft.anchor) return timeOf(drafts.get(draft.anchor.key)!) + draft.anchor.side * 0.5;
    if (draft.time) return draft.time;
    placing.add(draft.key);
    let time = draft.start ?? parseTime(draft.work?.created) ?? 0;
    for (const key of draft.preds) {
      const pred = drafts.get(key)!;
      if (pred.anchor?.side === -1 || placing.has(key)) continue;
      time = Math.max(time, timeOf(pred) + 1);
    }
    placing.delete(draft.key);
    draft.time = time;
    return time;
  };
  for (const draft of drafts.values()) if (!draft.anchor) timeOf(draft);
  for (const draft of drafts.values()) if (draft.anchor) draft.time = timeOf(draft);
  return [...drafts.values()].sort((a, b) => Number(a.later) - Number(b.later) || a.time - b.time || a.key.localeCompare(b.key, 'en', { numeric: true }));
}

/** The time line as the nodes are placed: knots of time and place, between which time runs evenly. */
class TimeLine {
  knots: { time: number; y: number }[] = [];
  constructor(public dayHeight: number) {}
  get last() { return this.knots.at(-1) ?? null; }
  add(time: number, y: number) { this.knots.push({ time, y }); }
  /** Where a time falls: between its knots, or a day to a day's length beyond them. */
  y(time: number): number {
    const knots = this.knots;
    if (!knots.length) return 0;
    const first = knots[0], last = knots.at(-1)!;
    if (time <= first.time) return first.y - (first.time - time) / day * this.dayHeight;
    if (time >= last.time) return last.y + (time - last.time) / day * this.dayHeight;
    let low = 0, high = knots.length - 1;
    while (high - low > 1) { const middle = (low + high) >> 1; if (knots[middle].time < time) low = middle; else high = middle; }
    const before = knots[low], next = knots[high];
    return before.y + (next.y - before.y) * (time - before.time) / (next.time - before.time);
  }
}

/** A lane as the nodes are placed: where its last node ends, and which node that is. */
interface Lane { end: number; tail: string | null }
/** What choosing a lane needs to know of the nodes placed so far. */
interface Placing { drafts: Map<string, Draft>; lanes: Lane[]; waiting: Map<string, number>; laneOf: Map<string, number>; gap: number; laneLimit: number }

/**
 * The lane a node goes in, at `at`: the lane of the work it follows, while that work is the lane's
 * last; else the first lane free there (nearest the work it follows, if any) that no work waiting on
 * its next is holding; past the lanes to fill, the lane that frees first (one not held, if it can);
 * else a new lane.
 */
function chooseLane(draft: Draft, anchor: Draft | null, at: number, { drafts, lanes, waiting, laneOf, gap, laneLimit }: Placing): number {
  // Another project's work after this one's leaves the lane to this project's work that goes on from it.
  const yields = draft.kind === 'elsewhere' && draft.anchor?.side === 1 && anchor!.succs.some(key => !drafts.get(key)!.anchor);
  const followed = yields ? -1 : draft.preds.map(key => lanes.findIndex(lane => lane.tail === key)).find(index => index >= 0) ?? -1;
  if (followed >= 0) return followed;
  const held = (lane: Lane) => lane.tail !== null && (waiting.get(lane.tail) ?? 0) > 0;
  const near = draft.preds.map(key => laneOf.get(key)).find(index => index !== undefined) ?? 0;
  let lane = -1;
  lanes.forEach((candidate, index) => {
    if (candidate.end + gap > at + 1e-9 || held(candidate)) return;
    if (lane < 0 || Math.abs(index - near) < Math.abs(lane - near)) lane = index;
  });
  if (lane >= 0) return lane;
  if (lanes.length >= laneLimit) {
    const all = lanes.map((candidate, index) => ({ candidate, index }));
    const free = all.filter(({ candidate }) => !held(candidate));
    return (free.length ? free : all).reduce((first, next) => next.candidate.end < first.candidate.end ? next : first).index;
  }
  return lanes.push({ end: -Infinity, tail: null }) - 1;
}

/** Where the week after the one starting at `after` starts: the next Monday, or today where today comes first. */
function nextEdge(after: number, today: number): number {
  const monday = addDays(weekStart(after), 7);
  return after < today && today < monday ? today : monday;
}

/**
 * Lanes and the time line together. Each node goes in its lane (`chooseLane`) at its time on the
 * time line. Time runs a day to a day's length at least, and longer where a node going on in its lane
 * would otherwise overlap the node above it: there time stretches, for every lane, so each node sits
 * at its own time. The time line is cut into weeks, each from its Monday, the last from today, and a
 * week holds the nodes that started in it whole: it ends below the last of them, and is never shorter
 * than `week` (room for its date). The work not started begins below today's.
 */
function place(nodes: Draft[], drafts: Map<string, Draft>, now: number, { dayHeight, nodeHeight, gap, week, laneLimit }: { dayHeight: number; nodeHeight: number; gap: number; week: number; laneLimit: number }) {
  const line = new TimeLine(dayHeight);
  const placing: Placing = { drafts, lanes: [], waiting: new Map(nodes.map(draft => [draft.key, draft.succs.length])), laneOf: new Map(), gap, laneLimit };
  const { lanes } = placing;
  const today = midnight(now);
  // The week being filled: where it starts, in time and on the time line.
  let edge: { time: number; y: number } | null = null;
  /** Starts the weeks up to `time`, each below the one before and below every node placed so far. */
  const reach = (time: number) => {
    if (!edge) { edge = { time: weekStart(time), y: 0 }; line.add(edge.time, 0); }
    for (let next = nextEdge(edge.time, today); next <= time; next = nextEdge(edge.time, today)) {
      edge = { time: next, y: Math.max(line.y(next), edge.y + week, ...lanes.map(lane => lane.end + gap)) };
      line.add(edge.time, edge.y);
    }
    return edge;
  };
  let later: number | null = null;
  for (const draft of nodes) {
    const anchor = draft.anchor ? drafts.get(draft.anchor.key)! : null;
    if (draft.later && later === null) {
      const last = reach(today);
      later = Math.max(line.y(addDays(today, 1)), last.y + week, ...lanes.map(lane => lane.end + gap));
    }
    // A node keeps a gap from its week's start, so a line turning into it turns between the two.
    const inside = draft.later ? -Infinity : reach(draft.time).y + gap;
    // A node of no time of its own sits a node above its work (at its time as the line stands), or below it.
    const timed = !anchor && !draft.later;
    const time = timed ? Math.max(draft.time, (line.last?.time ?? -Infinity) + 1) : draft.time;
    const at = timed ? Math.max(line.y(time), inside)
      : anchor && draft.anchor!.side === 1 ? anchor.y + nodeHeight + gap
      : draft.later ? later! + gap : Math.max(line.y(anchor!.time) - nodeHeight - gap, inside);
    const lane = chooseLane(draft, anchor, at, placing);
    const y = Math.max(at, lanes[lane].end + gap);
    if (timed) line.add(time, y);
    lanes[lane] = { end: y + nodeHeight, tail: draft.key };
    for (const key of draft.preds) placing.waiting.set(key, (placing.waiting.get(key) ?? 1) - 1);
    placing.laneOf.set(draft.key, lane);
    draft.lane = lane;
    draft.y = y;
  }
  // Today's week, also where no work started today.
  reach(today);
  return { line, lanes: lanes.length, later };
}

/**
 * The time line from the Monday on or before the first node (which may be drawn above the first
 * start) to below today and the last node, with the nodes moved onto it. Dates stop at today: what
 * comes below it has not started.
 */
function dates(nodes: Draft[], line: TimeLine, now: number, { nodeHeight, gap, week }: { nodeHeight: number; gap: number; week: number }, later: number | null) {
  const top = Math.min(...nodes.map(draft => draft.y));
  let origin = weekStart(Math.min(now, ...nodes.flatMap(draft => draft.start === null ? [] : [draft.start])));
  while (line.y(origin) > top + 1e-9) origin = addDays(origin, -7);
  const shift = -line.y(origin);
  for (const draft of nodes) draft.y += shift;
  const at = (time: number) => line.y(time) + shift;
  const today = midnight(now);
  const bottom = Math.max(at(today) + week, at(addDays(today, 1)), ...nodes.map(draft => draft.y + nodeHeight + gap));
  const weeks: Roadmap['weeks'] = [], months: Roadmap['months'] = [];
  for (let monday = origin; monday <= now; monday = addDays(monday, 7)) weeks.push({ y: at(monday), at: monday });
  for (let month = new Date(origin); month.getTime() <= now; month.setMonth(month.getMonth() + 1, 1)) {
    if (month.getDate() === 1) months.push({ y: at(month.getTime()), at: month.getTime() });
  }
  // The origin's own month starts the list when it begins later.
  if (!months.length || months[0].y > 0) months.unshift({ y: 0, at: origin });
  return { origin, height: bottom, weeks, months, today: at(today), later: later === null ? null : later + shift,
    line: { knots: line.knots.map(knot => ({ time: knot.time, y: knot.y + shift })), dayHeight: line.dayHeight } };
}

/** Where a time falls on a roadmap's time line: between its knots, or a day to a day's length beyond them. */
export function timeY({ line }: Pick<Roadmap, 'line'>, time: number): number {
  const { knots, dayHeight } = line;
  if (!knots.length) return 0;
  const first = knots[0], last = knots.at(-1)!;
  if (time <= first.time) return first.y - (first.time - time) / day * dayHeight;
  if (time >= last.time) return last.y + (time - last.time) / day * dayHeight;
  const high = knots.findIndex(knot => knot.time >= time), before = knots[high - 1], next = knots[high];
  return before.y + (next.y - before.y) * (time - before.time) / (next.time - before.time);
}

/** The time at a place on a roadmap's time line: `timeY` the other way. */
export function yTime({ line }: Pick<Roadmap, 'line'>, y: number): number {
  const { knots, dayHeight } = line;
  if (!knots.length) return 0;
  const first = knots[0], last = knots.at(-1)!;
  if (y <= first.y) return first.time - (first.y - y) / dayHeight * day;
  if (y >= last.y) return last.time + (y - last.y) / dayHeight * day;
  const high = knots.findIndex(knot => knot.y >= y), before = knots[high - 1], next = knots[high];
  return next.y === before.y ? before.time : before.time + (next.time - before.time) * (y - before.y) / (next.y - before.y);
}

/** The roadmap of a project's work (`work`, its snapshot's), the project being `projectId`. */
export function roadmap(work: readonly Work[], projectId: string, options: RoadmapOptions = {}): Roadmap {
  return layout([{ projectId, work }], false, options);
}

/** The roadmap of several projects' work together, on one time line, its nodes keyed by project (workKey). */
export function roadmapOf(sources: readonly RoadmapSource[], options: RoadmapOptions = {}): Roadmap {
  return layout(sources, true, options);
}

function layout(sources: readonly RoadmapSource[], several: boolean, options: RoadmapOptions): Roadmap {
  const { show = 'all', now = Date.now(), dayHeight = 1, nodeHeight = 7, gap = 1, week = 0, lanes: laneLimit = Infinity } = options;
  const built = graph(sources, several, show, now);
  const nodes = order(built);
  const placed = place(nodes, built.drafts, now, { dayHeight, nodeHeight, gap, week, laneLimit });
  const line = dates(nodes, placed.line, now, { nodeHeight, gap, week }, placed.later);
  return {
    nodes: nodes.map(({ preds: _preds, succs: _succs, anchor: _anchor, time: _time, ...node }) => node),
    edges: built.edges, lanes: placed.lanes, ...line, counts: built.counts,
  };
}

export type RoadmapMove = 'left' | 'right' | 'up' | 'down' | 'first' | 'last';
/**
 * The node a key moves to from another: along its lane, in time (up, down), to the nearest node in
 * the nearest lane to the left or right that has one (left, right), or to the first or last in time;
 * null when there is none.
 */
export function neighbour(map: Pick<Roadmap, 'nodes'>, key: string, move: RoadmapMove): string | null {
  const nodes = map.nodes;
  if (move === 'first' || move === 'last') return (move === 'first' ? nodes[0] : nodes.at(-1))?.key ?? null;
  const from = nodes.find(node => node.key === key);
  if (!from) return null;
  if (move === 'up' || move === 'down') {
    const lane = nodes.filter(node => node.lane === from.lane).sort((a, b) => a.y - b.y);
    return lane[lane.indexOf(from) + (move === 'up' ? -1 : 1)]?.key ?? null;
  }
  const step = move === 'left' ? -1 : 1;
  const lanes = Math.max(...nodes.map(node => node.lane)) + 1;
  for (let lane = from.lane + step; lane >= 0 && lane < lanes; lane += step) {
    const there = nodes.filter(node => node.lane === lane);
    if (there.length) return there.reduce((best, node) => Math.abs(node.y - from.y) < Math.abs(best.y - from.y) ? node : best).key;
  }
  return null;
}
