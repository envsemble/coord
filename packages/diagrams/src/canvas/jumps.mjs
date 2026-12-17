// How routes are drawn: their corners rounded, and where one relation's
// route crosses another's, the level line hopping round the upright one in a
// small half circle, so two lines that cross read as crossing, not as
// joined. Only the drawn line changes; its hit area keeps the plain route.

export const JUMP = 5;
/** The most a corner is rounded by; less where its segments are short. */
export const CORNER = 8;
// No jump this close to a route's end where its arrowhead, diamond or crow's
// foot sits (whether on the line that jumps or the one it jumps), less at a
// plain end, nor this close to a corner's curve.
const MARKER_ROOM = 24;
const PLAIN_ROOM = JUMP * 2;
const BEND_ROOM = JUMP + 2;

const parse = (d) => {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const points = [];
  for (let i = 0; i + 1 < n.length; i += 2)
    points.push({ x: n[i], y: n[i + 1] });
  return points;
};
const num = (v) => String(Math.round(v * 100) / 100);

/**
 * How much each corner of a route is rounded: by CORNER, or by half the
 * shorter of its two segments; not at all where they do not turn square.
 */
function cornerRadii(p) {
  const radii = new Array(p.length).fill(0);
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1];
    const first = Math.abs(b.x - a.x) + Math.abs(b.y - a.y),
      second = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
    const square =
      (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.x - c.x) < 0.01) ||
      (Math.abs(a.x - b.x) < 0.01 && Math.abs(b.y - c.y) < 0.01);
    if (square) radii[i] = Math.min(CORNER, first / 2, second / 2);
  }
  return radii;
}
/** Whether a relation draws a marker at its start and at its end. */
function markedEnds(e) {
  const fk = e.stereotype === "foreign key";
  const start =
    fk || (e.type === "association" && Boolean(e.sourceAggregation));
  const end =
    fk ||
    e.type === "generalization" ||
    e.stereotype === "dependency" ||
    Boolean(e.navigable) ||
    Boolean(e.targetAggregation);
  return [start, end];
}
const roomOf = (marked) => (marked ? MARKER_ROOM : PLAIN_ROOM);
const toward = (from, to, by) => {
  const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y) || 1;
  return {
    x: from.x + ((to.x - from.x) / length) * by,
    y: from.y + ((to.y - from.y) / length) * by,
  };
};

/**
 * Each route of `scene` as it is drawn, with rounded corners and its jumps:
 * a map from `edge:<id>` or `group:<id>` to its paths, in the order the
 * scene lists them (`branchPaths` before `paths` for a relation in a
 * generalization tree, as it is drawn). Straight routes that jump nothing
 * are left out.
 */
export function drawnRoutes(scene) {
  const routes = [];
  for (const g of scene.generalizationGroups || [])
    routes.push({
      key: `group:${g.id}`,
      paths: g.paths || [],
      rooms: [MARKER_ROOM, MARKER_ROOM],
    });
  for (const e of scene.edges || []) {
    const paths = e.branchPaths || e.paths || [];
    // A route drawn in pieces (a branch of a tree) keeps the most room.
    const rooms =
      paths.length === 1 && !e.branchPaths
        ? markedEnds(e).map(roomOf)
        : [MARKER_ROOM, MARKER_ROOM];
    routes.push({ key: `edge:${e.id}`, paths, rooms });
  }
  // Every upright segment, by its x.
  const uprights = [];
  for (const r of routes)
    for (const d of r.paths) {
      const p = parse(d);
      for (let i = 1; i < p.length; i++)
        if (Math.abs(p[i].x - p[i - 1].x) < 0.01 && p[i].y !== p[i - 1].y)
          uprights.push({
            key: r.key,
            x: p[i].x,
            y0: Math.min(p[i].y, p[i - 1].y),
            y1: Math.max(p[i].y, p[i - 1].y),
            // Where the route ends on this segment, with the room its
            // marker there needs.
            ends: [
              ...(i === 1 ? [{ y: p[0].y, room: r.rooms[0] }] : []),
              ...(i === p.length - 1 ? [{ y: p[i].y, room: r.rooms[1] }] : []),
            ],
          });
    }
  uprights.sort((a, b) => a.x - b.x);
  const firstAt = (x) => {
    let lo = 0,
      hi = uprights.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (uprights[mid].x < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const drawn = new Map();
  for (const r of routes) {
    let any = false;
    const paths = r.paths.map((d) => {
      const p = parse(d);
      if (p.length < 2) return d;
      const radii = cornerRadii(p);
      let out = `M${num(p[0].x)} ${num(p[0].y)}`;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          b = p[i];
        const level = Math.abs(a.y - b.y) < 0.01 && a.x !== b.x;
        const crossings = [];
        if (level) {
          const dir = b.x > a.x ? 1 : -1;
          const lo = Math.min(a.x, b.x),
            hi = Math.max(a.x, b.x);
          const startRoom = i === 1 ? r.rooms[0] : BEND_ROOM + radii[i - 1];
          const endRoom =
            i === p.length - 1 ? r.rooms[1] : BEND_ROOM + radii[i];
          for (let k = firstAt(lo); k < uprights.length; k++) {
            const u = uprights[k];
            if (u.x >= hi) break;
            if (u.key === r.key) continue;
            // The upright must pass through, not end on, the level line.
            if (!(u.y0 < a.y - 0.5 && u.y1 > a.y + 0.5)) continue;
            const along = (u.x - a.x) * dir;
            const length = (b.x - a.x) * dir;
            if (along < startRoom || length - along < endRoom) continue;
            if (u.ends.some((end) => Math.abs(end.y - a.y) < end.room))
              continue;
            crossings.push(u.x);
          }
          crossings.sort((m, n) => (m - n) * dir);
          // Two jumps that would touch become one.
          const kept = [];
          for (const x of crossings)
            if (!kept.length || Math.abs(x - kept.at(-1)) > JUMP * 2 + 2)
              kept.push(x);
          // The half circle hangs below the line, whichever way it runs.
          const sweep = dir > 0 ? 0 : 1;
          for (const x of kept) {
            out += ` L${num(x - dir * JUMP)} ${num(a.y)} A${JUMP} ${JUMP} 0 0 ${sweep} ${num(x + dir * JUMP)} ${num(a.y)}`;
            any = true;
          }
        }
        if (radii[i]) {
          // Up to the corner's curve, then round it.
          const before = toward(b, a, radii[i]),
            after = toward(b, p[i + 1], radii[i]);
          out += ` L${num(before.x)} ${num(before.y)} Q${num(b.x)} ${num(b.y)} ${num(after.x)} ${num(after.y)}`;
          any = true;
        } else out += ` L${num(b.x)} ${num(b.y)}`;
      }
      return out;
    });
    if (any) drawn.set(r.key, paths);
  }
  return drawn;
}
