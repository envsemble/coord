// How much each line's name may grow, zoomed out, before it would reach a
// box, another line's name or another line: the camera grows names against
// the zoom to keep them readable, each by no more than its room.

/** The most a name grows by. */
export const LABEL_BOOST = 1.7;
// Kept clear round a grown name.
const CLEAR = 2;

const numbers = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);

/**
 * The scale about its centre at which a box `w`×`h` centred `dx`, `dy` from
 * an obstacle of half-size `ow`, `oh` first touches it: unbounded when it
 * already overlaps it (it is placed there; growing changes little).
 */
function reach(dx, dy, w, h, ow, oh) {
  const x = (Math.abs(dx) - ow - CLEAR) / (w / 2),
    y = (Math.abs(dy) - oh - CLEAR) / (h / 2);
  if (x < 1 && y < 1) return Infinity;
  return Math.max(x, y);
}

/**
 * Each name label's room in `scene`, by its id: the scale, from 1 up to
 * LABEL_BOOST, it may grow to about its centre.
 */
export function labelRooms(scene) {
  const names = [];
  for (const e of scene.edges || [])
    for (const l of e.labels || [])
      if (l.kind === "name" && l.width && l.height)
        names.push({
          id: l.id,
          edge: e.id,
          cx: l.x + l.width / 2,
          cy: l.y + l.height / 2,
          w: l.width,
          h: l.height,
        });
  if (!names.length) return new Map();
  // Boxes, the multiplicities that do not grow, and every line's segments,
  // as rectangles by centre and half-size.
  const fixed = [];
  for (const n of scene.nodes || [])
    fixed.push({
      cx: n.x + n.width / 2,
      cy: n.y + n.height / 2,
      hw: n.width / 2,
      hh: n.height / 2,
    });
  const segments = (key, paths) => {
    for (const d of paths || []) {
      const n = numbers(d);
      for (let i = 2; i + 1 < n.length; i += 2) {
        const [x0, y0, x1, y1] = [n[i - 2], n[i - 1], n[i], n[i + 1]];
        fixed.push({
          key,
          cx: (x0 + x1) / 2,
          cy: (y0 + y1) / 2,
          hw: Math.abs(x1 - x0) / 2,
          hh: Math.abs(y1 - y0) / 2,
        });
      }
    }
  };
  for (const g of scene.generalizationGroups || [])
    segments(`group:${g.id}`, g.paths);
  for (const e of scene.edges || []) {
    segments(e.id, e.branchPaths || e.paths);
    for (const l of e.labels || [])
      if (l.kind !== "name")
        fixed.push({
          cx: l.x + l.width / 2,
          cy: l.y + l.height / 2,
          hw: l.width / 2,
          hh: l.height / 2,
        });
  }
  const rooms = new Map();
  for (const a of names) {
    let room = LABEL_BOOST;
    for (const o of fixed) {
      // A name sits on its own line.
      if (o.key === a.edge) continue;
      room = Math.min(
        room,
        reach(o.cx - a.cx, o.cy - a.cy, a.w, a.h, o.hw, o.hh),
      );
      if (room <= 1) break;
    }
    // Two names grow together: each as far as they meet.
    for (const b of names) {
      if (b === a || room <= 1) continue;
      const x = (Math.abs(b.cx - a.cx) - CLEAR) / ((a.w + b.w) / 2),
        y = (Math.abs(b.cy - a.cy) - CLEAR) / ((a.h + b.h) / 2);
      if (x >= 1 || y >= 1) room = Math.min(room, Math.max(x, y));
    }
    rooms.set(a.id, Math.max(1, Math.floor(room * 20) / 20));
  }
  return rooms;
}
