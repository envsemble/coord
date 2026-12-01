// The roadmap's edges as lines that never pass under a node they do not join. Lanes are rows of
// nodes with a channel between each two (and one above the first and below the last), where nothing
// stands. An edge leaves its node into the gap after it (or out of its bottom or top, where the next
// node starts before it ends), runs along the channels, crosses each lane between where that lane has
// room, and comes into its node from the gap before it (or into its top or bottom). Edges in one
// channel that would run over each other take tracks of their own; edges from one node share theirs,
// so a fan-out reads as one line that branches. Pure, so it is unit-tested; RoadmapPage draws it.
import type { RoadmapEdge, RoadmapNode } from './roadmap';

/** A node's box on the canvas. */
export interface Box { left: number; top: number; right: number; bottom: number; middle: number }
export interface Point { x: number; y: number }
/** Where the lanes are: the top of the first, the distance from one lane to the next, and a node's height. */
export interface LaneGeometry { top: number; pitch: number; height: number }
export interface Route { edge: RoadmapEdge; points: Point[] }

/** How far a line keeps from a node it passes, and how far apart two tracks of a channel are. */
const clear = 8, track = 5;

/** The middle of channel `channel`: above lane `channel`, below the lane before it. */
const channelY = (geometry: LaneGeometry, channel: number) => geometry.top + channel * geometry.pitch - (geometry.pitch - geometry.height) / 2;

/** The stretches of each lane its nodes take, a little wider than the nodes, in order and merged. */
function taken(nodes: readonly RoadmapNode[], boxOf: (node: RoadmapNode) => Box) {
  const lanes = new Map<number, [number, number][]>();
  for (const node of nodes) {
    const box = boxOf(node);
    lanes.set(node.lane, [...lanes.get(node.lane) ?? [], [box.left - clear, box.right + clear]]);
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
   * Where a line at `x` can cross lane `lane`: `x` where it is free, else in the gap at the nearer end of
   * what stands there (toward `target`), down its middle where the gap is narrow.
   */
  const crossing = (lane: number, x: number, target: number) => {
    const spans = lanes.get(lane) ?? [];
    const at = spans.findIndex(([start, end]) => x > start && x < end);
    if (at < 0) return x;
    const [start, end] = spans[at];
    const after = Math.min(end + 8, (end + (spans[at + 1]?.[0] ?? Infinity)) / 2);
    const before = Math.max(start - 8, (start + (spans[at - 1]?.[1] ?? -Infinity)) / 2);
    if (target >= end) return after;
    if (target <= start) return before;
    return x - start < end - x ? before : after;
  };
  /** Whether anything stands in lane `lane` between `from` and `to`. */
  const blocked = (lane: number, from: number, to: number) => (lanes.get(lane) ?? []).some(([start, end]) => start < to - clear && end > from + clear);

  const drawn = edges.map((edge): Route => {
    const a = byKey.get(edge.from)!, b = byKey.get(edge.to)!;
    const from = boxOf(a), to = boxOf(b);
    const reach = 2;
    const forward = to.left >= from.right + 8;
    if (a.lane === b.lane && forward && !blocked(a.lane, from.right, to.left)) return { edge, points: [{ x: from.right, y: from.middle }, { x: to.left - reach, y: to.middle }] };
    const down = b.lane >= a.lane;
    // The channels next to each end, toward the other; the lanes between them are crossed.
    const first = down ? a.lane + 1 : a.lane;
    const last = b.lane === a.lane ? first : down ? b.lane : b.lane + 1;
    const points: Point[] = [];
    let x: number, end: number;
    if (forward) {
      const room = Math.min(14, (to.left - from.right) / 2);
      x = from.right + room; end = to.left - room;
      points.push({ x: from.right, y: from.middle }, { x, y: from.middle });
    } else {
      // The next node starts before this one ends: out of its bottom (or top), into the other's top (or bottom), where they overlap if they do.
      const overlap = Math.min(from.right, to.right) - 16;
      x = Math.min(Math.max(to.left + 24, from.left + 16), from.right - 16);
      end = Math.min(to.left + 24, to.right - 16);
      if (x <= overlap && end <= overlap) end = x = Math.min(x, end);
      points.push({ x, y: down ? from.bottom : from.top });
    }
    let channel = first;
    points.push({ x, y: channelY(geometry, channel) });
    while (channel !== last) {
      const lane = channel > last ? channel - 1 : channel;
      x = crossing(lane, x, end);
      points.push({ x, y: channelY(geometry, channel) });
      channel += channel > last ? -1 : 1;
      points.push({ x, y: channelY(geometry, channel) });
    }
    points.push({ x: end, y: channelY(geometry, channel) });
    if (forward) points.push({ x: end, y: to.middle }, { x: to.left - reach, y: to.middle });
    else points.push({ x: end, y: b.lane > a.lane ? to.top - reach : to.bottom + reach });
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
 * Runs along one channel that overlap take tracks of their own, a few pixels apart, so no two edges
 * share a line; runs from the same node share their track, so its edges branch from one line.
 */
function separate(drawn: Route[], geometry: LaneGeometry): Route[] {
  const channels = new Map<number, { route: Route; index: number; from: number; to: number }[]>();
  for (const route of drawn) {
    route.points.forEach((point, index) => {
      const next = route.points[index + 1];
      if (!next || Math.abs(point.y - next.y) > 0.01 || index === 0 || index === route.points.length - 2) return;
      const channel = Math.round((point.y - channelY(geometry, 0)) / geometry.pitch);
      if (Math.abs(channelY(geometry, channel) - point.y) > 0.01) return;
      channels.set(channel, [...channels.get(channel) ?? [], { route, index, from: Math.min(point.x, next.x), to: Math.max(point.x, next.x) }]);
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
      points[run.index] = { ...points[run.index], y: points[run.index].y + offsets[chosen] };
      points[run.index + 1] = { ...points[run.index + 1], y: points[run.index + 1].y + offsets[chosen] };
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
