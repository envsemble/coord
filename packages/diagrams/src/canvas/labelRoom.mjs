// How much each label of a line (its name, the counts at its ends) may grow,
// zoomed out, and from where: the camera grows labels against the zoom to
// keep them readable, each by no more than its room, about the point of it
// (its centre, a side or a corner) that leaves it the most.

/** The most a label grows by. Keep camera.js's LABEL_BOOST the same. */
export const LABEL_BOOST = 1.7;
// Kept clear round a grown label.
const CLEAR = 2;
// The points a label may grow about, as fractions of its width and height:
// its centre first, so that it stays centred where that leaves it as much.
const ORIGINS = [
  [0.5, 0.5],
  [0, 0.5],
  [1, 0.5],
  [0.5, 0],
  [0.5, 1],
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
const STEP = 0.05;

const numbers = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
const overlaps = (a, b, gap) =>
  a.x0 < b.x1 + gap &&
  b.x0 < a.x1 + gap &&
  a.y0 < b.y1 + gap &&
  b.y0 < a.y1 + gap;

/** A label's rectangle grown by `s` about origin `o` (fractions). */
function grown(l, [fx, fy], s) {
  const ox = l.x0 + (l.x1 - l.x0) * fx,
    oy = l.y0 + (l.y1 - l.y0) * fy;
  return {
    x0: ox + (l.x0 - ox) * s,
    x1: ox + (l.x1 - ox) * s,
    y0: oy + (l.y0 - oy) * s,
    y1: oy + (l.y1 - oy) * s,
  };
}

/**
 * Each label's room in `scene`, by its id: `{ scale, origin }`, the scale
 * from 1 up to LABEL_BOOST it may grow to, and the point (as CSS percentages)
 * it grows about. What stops it: a box, another label as it grows too, or a
 * line other than its own that runs along it (one that crosses it, as a
 * label may cross a line, does not).
 */
export function labelRooms(scene) {
  const labels = [];
  for (const e of scene.edges || [])
    for (const l of e.labels || []) {
      if (!l.width || !l.height) continue;
      // A count at a line's end is drawn smaller than its place, centred in
      // it (UMLRelation.jsx's MultiplicityLabel).
      const [w, h] =
        l.kind === "name"
          ? [l.width, l.height]
          : [String(l.text).length * 7 + 6, 16];
      const x = l.x + (l.width - w) / 2,
        y = l.y + (l.height - h) / 2;
      labels.push({ id: l.id, edge: e.id, x0: x, y0: y, x1: x + w, y1: y + h });
    }
  const rooms = new Map();
  if (!labels.length) return rooms;
  const boxes = (scene.nodes || []).map((n) => ({
    x0: n.x,
    y0: n.y,
    x1: n.x + n.width,
    y1: n.y + n.height,
  }));
  const runs = [];
  const addRuns = (key, paths) => {
    for (const d of paths || []) {
      const n = numbers(d);
      for (let i = 2; i + 1 < n.length; i += 2) {
        const [x0, y0, x1, y1] = [n[i - 2], n[i - 1], n[i], n[i + 1]];
        runs.push({
          key,
          level: Math.abs(y1 - y0) < 0.5,
          x0: Math.min(x0, x1),
          x1: Math.max(x0, x1),
          y0: Math.min(y0, y1),
          y1: Math.max(y0, y1),
        });
      }
    }
  };
  for (const g of scene.generalizationGroups || [])
    addRuns(`group:${g.id}`, g.paths);
  for (const e of scene.edges || []) addRuns(e.id, e.branchPaths || e.paths);
  for (const a of labels) {
    // Only what lies within its reach at the most it grows matters.
    const reach = grown(a, [0.5, 0.5], LABEL_BOOST * 2 - 1);
    const near = (o) => overlaps(o, reach, CLEAR);
    const blocks = [
      ...boxes.filter(near),
      // A level line along the label (they read level), not its own: one
      // that crosses it only passes under it, as a label may cross a line.
      ...runs.filter((r) => r.key !== a.edge && r.level && near(r)),
    ];
    const others = labels.filter((b) => b !== a && near(b));
    // Two labels near each other grow alike, so each is checked against
    // the other grown as much.
    const free = (rect, scale) =>
      !blocks.some((o) => overlaps(rect, o, CLEAR)) &&
      !others.some((b) => overlaps(rect, grown(b, [0.5, 0.5], scale), CLEAR));
    let best = { scale: 1, origin: ORIGINS[0] };
    // A label already touching something stays as it is.
    if (free(a, 1))
      for (const origin of ORIGINS) {
        let scale = 1;
        while (
          scale + STEP <= LABEL_BOOST + 1e-9 &&
          free(grown(a, origin, scale + STEP), scale + STEP)
        )
          scale += STEP;
        if (scale > best.scale + 1e-9) best = { scale, origin };
        if (best.scale >= LABEL_BOOST - 1e-9) break;
      }
    rooms.set(a.id, {
      scale: Math.round(best.scale * 100) / 100,
      origin: `${best.origin[0] * 100}% ${best.origin[1] * 100}%`,
    });
  }
  return rooms;
}
