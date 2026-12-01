// The roadmap's edges as lines that never pass under a node they do not join. Lanes are columns of
// nodes with a channel between each two (and one left of the first and right of the last), where
// nothing stands. An edge leaves its node into the gap below it (or out of its side, where the next
// node starts before it ends), runs down the channels, crosses each lane where that lane has room, and
// comes into its node from the gap above it (or into its side). Edges in one channel that would run
// over each other take tracks of their own; edges from one node share theirs, so a fan-out reads as
// one line that branches. Pure, so it is unit-tested; RoadmapPage draws it.
import type { RoadmapEdge, RoadmapNode } from './roadmap';

/** A node's box on the canvas, with `center` its middle across. */
export interface Box { left: number; top: number; right: number; bottom: number; center: number }
export interface Point { x: number; y: number }
/** Where the lanes are: the left of the first, the distance from one lane to the next, and a node's width. */
export interface LaneGeometry { left: number; pitch: number; width: number }
export interface Route { edge: RoadmapEdge; points: Point[] }

/** How far a line keeps from a node it passes, and how far apart two tracks of a channel are. */
const clear = 8, track = 5;

/** The middle of channel `channel`: left of lane `channel`, right of the lane before it. */
const channelX = (geometry: LaneGeometry, channel: number) => geometry.left + channel * geometry.pitch - (geometry.pitch - geometry.width) / 2;

/** The stretches of each lane its nodes take, a little longer than the nodes, in order and merged. */
function taken(nodes: readonly RoadmapNode[], boxOf: (node: RoadmapNode) => Box) {
  const lanes = new Map<number, [number, number][]>();
  for (const node of nodes) {
    const box = boxOf(node);
    lanes.set(node.lane, [...lanes.get(node.lane) ?? [], [box.top - clear, box.bottom + clear]]);
  }
  for (const [lane, spans] of lanes) {
    spans.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const span of spans) {
      const last = merged.at(-1);
      if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]); else merged.push([...span]);
    }
    lanes.set(lane, merged);
  }
  return lanes;
}

/** Each edge's line through the gaps, as points joined by straight runs, ending where its arrowhead's tip goes. */
export function routes(nodes: readonly RoadmapNode[], edges: readonly RoadmapEdge[], boxOf: (node: RoadmapNode) => Box, geometry: LaneGeometry): Route[] {
  const byKey = new Map(nodes.map(node => [node.key, node]));
  const lanes = taken(nodes, boxOf);
  /**
   * Where a line at `y` can cross lane `lane`: `y` where it is free, else in the gap at the nearer end of
   * what stands there (toward `target`), down its middle where the gap is narrow.
   */
  const crossing = (lane: number, y: number, target: number) => {
    const spans = lanes.get(lane) ?? [];
    const at = spans.findIndex(([start, end]) => y > start && y < end);
    if (at < 0) return y;
    const [start, end] = spans[at];
    const after = Math.min(end + 8, (end + (spans[at + 1]?.[0] ?? Infinity)) / 2);
    const before = Math.max(start - 8, (start + (spans[at - 1]?.[1] ?? -Infinity)) / 2);
    if (target >= end) return after;
    if (target <= start) return before;
    return y - start < end - y ? before : after;
  };
  /** Whether anything stands in lane `lane` between `from` and `to`. */
  const blocked = (lane: number, from: number, to: number) => (lanes.get(lane) ?? []).some(([start, end]) => start < to - clear && end > from + clear);

  const drawn = edges.map((edge): Route => {
    const a = byKey.get(edge.from)!, b = byKey.get(edge.to)!;
    const from = boxOf(a), to = boxOf(b);
    const reach = 2;
    const forward = to.top >= from.bottom + 8;
    if (a.lane === b.lane && forward && !blocked(a.lane, from.bottom, to.top)) return { edge, points: [{ x: from.center, y: from.bottom }, { x: to.center, y: to.top - reach }] };
    const right = b.lane >= a.lane;
    // The channels next to each end, toward the other; the lanes between them are crossed.
    const first = right ? a.lane + 1 : a.lane;
    const last = b.lane === a.lane ? first : right ? b.lane : b.lane + 1;
    const points: Point[] = [];
    let y: number, end: number;
    if (forward) {
      const room = Math.min(14, (to.top - from.bottom) / 2);
      y = from.bottom + room; end = to.top - room;
      points.push({ x: from.center, y: from.bottom }, { x: from.center, y });
    } else {
      // The next node starts before this one ends: out of its side, into the other's side, where they overlap if they do.
      const overlap = Math.min(from.bottom, to.bottom) - 16;
      y = Math.min(Math.max(to.top + 24, from.top + 16), from.bottom - 16);
      end = Math.min(to.top + 24, to.bottom - 16);
      if (y <= overlap && end <= overlap) end = y = Math.min(y, end);
      points.push({ x: right ? from.right : from.left, y });
    }
    let channel = first;
    points.push({ x: channelX(geometry, channel), y });
    while (channel !== last) {
      const lane = channel > last ? channel - 1 : channel;
      y = crossing(lane, y, end);
      points.push({ x: channelX(geometry, channel), y });
      channel += channel > last ? -1 : 1;
      points.push({ x: channelX(geometry, channel), y });
    }
    points.push({ x: channelX(geometry, channel), y: end });
    if (forward) points.push({ x: to.center, y: end }, { x: to.center, y: to.top - reach });
    else points.push({ x: b.lane > a.lane ? to.left - reach : to.right + reach, y: end });
    return { edge, points: simplify(points) };
  });
  return separate(drawn, geometry);
}

/** The points without repeats and without points in the middle of a straight run. */
function simplify(points: Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    const last = kept.at(-1);
    if (last && Math.abs(last.x - point.x) < 0.01 && Math.abs(last.y - point.y) < 0.01) continue;
    const before = kept.at(-2);
    if (before && last && ((Math.abs(before.x - last.x) < 0.01 && Math.abs(last.x - point.x) < 0.01) || (Math.abs(before.y - last.y) < 0.01 && Math.abs(last.y - point.y) < 0.01))) kept.pop();
    kept.push(point);
  }
  return kept;
}

/**
 * Runs down one channel that overlap take tracks of their own, a few pixels apart, so no two edges
 * share a line; runs from the same node share their track, so its edges branch from one line.
 */
function separate(drawn: Route[], geometry: LaneGeometry): Route[] {
  const channels = new Map<number, { route: Route; index: number; from: number; to: number }[]>();
  for (const route of drawn) {
    route.points.forEach((point, index) => {
      const next = route.points[index + 1];
      if (!next || Math.abs(point.x - next.x) > 0.01 || index === 0 || index === route.points.length - 2) return;
      const channel = Math.round((point.x - channelX(geometry, 0)) / geometry.pitch);
      if (Math.abs(channelX(geometry, channel) - point.x) > 0.01) return;
      channels.set(channel, [...channels.get(channel) ?? [], { route, index, from: Math.min(point.y, next.y), to: Math.max(point.y, next.y) }]);
    });
  }
  const offsets = [0, -track, track];
  for (const runs of channels.values()) {
    runs.sort((a, b) => a.from - b.from || a.route.edge.from.localeCompare(b.route.edge.from));
    const tracks: { owner: string; to: number }[][] = offsets.map(() => []);
    for (const run of runs) {
      const owner = run.route.edge.from;
      let chosen = tracks.findIndex(taken => taken.every(other => other.owner === owner || other.to + clear < run.from));
      if (chosen < 0) chosen = 0;
      tracks[chosen].push({ owner, to: run.to });
      if (!offsets[chosen]) continue;
      const points = run.route.points;
      points[run.index] = { ...points[run.index], x: points[run.index].x + offsets[chosen] };
      points[run.index + 1] = { ...points[run.index + 1], x: points[run.index + 1].x + offsets[chosen] };
    }
  }
  return drawn;
}

/** A route as an SVG path: straight runs joined by small rounded corners. */
export function pathOf(points: readonly Point[], radius = 6): string {
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index++) {
    const point = points[index], before = points[index - 1], next = points[index + 1];
    if (!next) { path += ` L ${point.x} ${point.y}`; break; }
    const into = Math.hypot(point.x - before.x, point.y - before.y), out = Math.hypot(next.x - point.x, next.y - point.y);
    const r = Math.min(radius, into / 2, out / 2);
    const enter = { x: point.x - (point.x - before.x) / into * r, y: point.y - (point.y - before.y) / into * r };
    const leave = { x: point.x + (next.x - point.x) / out * r, y: point.y + (next.y - point.y) / out * r };
    path += ` L ${enter.x} ${enter.y} Q ${point.x} ${point.y} ${leave.x} ${leave.y}`;
  }
  return path;
}
