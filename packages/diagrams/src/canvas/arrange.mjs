// Routes a diagram's relations round its boxes where the layout placed them.
// ELK places the boxes; the lines come from libavoid (see router.mjs), round
// the boxes where they stand. This file chooses where each line leaves its
// boxes (a foreign key at its column's row, other relations on the side
// facing the other end, spread so no two meet), draws self relations and
// generalization trees, and places the labels. It runs when a diagram is
// laid out, and again on a change view's shared layout, keeping the lines
// that still fit (prepareComparison.cjs).

import {
  ROW,
  changeTag,
  nodeAnatomy,
  rowOffset,
  textWidth,
} from "./anatomy.mjs";
import { BUFFER, routeAll } from "./router.mjs";

// Clearance kept from the boxes a self loop passes.
const MARGIN = 12;
// The margin a line crosses straight out of its box before it may turn, as
// room allows, so arrowheads, diamonds and crow's feet sit on a straight
// line: past it, the router's own clearance.
const PAD = 12;
// The distance between the places other lines may leave a side from.
const SLOT = 32;
// A line counts as sent far round when it is this much longer than the
// distance between its ends, and is taken the short way when that is this
// much shorter, crossing at most this many more lines.
const DETOUR = { ratio: 1.4, length: 200, shorter: 0.7, crossings: 2 };
// A gap between two boxes narrow enough that lines leaving their facing
// sides at one place would run on each other.
const ACROSS = 160;
// The least room between the ends along one side of a box: relations into
// one row spread along the side rather than meet.
export const END_GAP = 16;
// The places a foreign key's line may leave its box from, on its left or
// right: its row's middle for one line; for two, near the row's edges,
// still within it, so they do not meet. Three or more (a key many tables
// refer to) take both sides, each at the row's middle and edges, and meet
// there past six.
const IN_ROW = [0, -Math.floor(ROW / 2) + 1, Math.floor(ROW / 2) - 1];
/**
 * Places ends along a side, each as near where it wants to be (its row) as
 * the others allow, END_GAP apart, within lo..hi: the positions that move
 * the ends least, keeping their order (isotonic regression by pooling).
 */
export function spreadEnds(wanted, lo, hi, gap = END_GAP) {
  const n = wanted.length;
  if (n < 2) return wanted.map((y) => Math.min(hi, Math.max(lo, y)));
  const step = Math.min(gap, (hi - lo) / (n - 1));
  const order = wanted.map((y, i) => i).sort((a, b) => wanted[a] - wanted[b]);
  // Shifted by their rank, the ends need only keep their order: pool each
  // run that would not, at its mean.
  const pools = [];
  order.forEach((i, rank) => {
    pools.push({ sum: wanted[i] - rank * step, count: 1 });
    while (
      pools.length > 1 &&
      pools.at(-2).sum / pools.at(-2).count >=
        pools.at(-1).sum / pools.at(-1).count
    ) {
      const last = pools.pop();
      pools.at(-1).sum += last.sum;
      pools.at(-1).count += last.count;
    }
  });
  const placed = [];
  for (const pool of pools)
    for (let k = 0; k < pool.count; k++)
      placed.push(pool.sum / pool.count + placed.length * step);
  // Kept within the side, the whole run moved as one.
  const shift =
    placed[0] < lo
      ? lo - placed[0]
      : placed[n - 1] > hi
        ? hi - placed[n - 1]
        : 0;
  const result = Array(n);
  order.forEach((i, rank) => (result[i] = placed[rank] + shift));
  return result;
}
// How far a generalization tree's junction stands out from its supertype.
const JUNCTION = 28;
// How far past its subtypes a tree's branches gather, when they stand
// together beyond its supertype's side, and the least way that saves.
const GATHER = 32;
const GATHER_GAIN = 96;
// The scene's padding, as the layout gives it.
const PADDING = 28;
// A package's region: the room round its elements, and above them for its
// name (as the grouped layout draws it).
const PACKAGE_MARGIN = 28;
const PACKAGE_HEADER = 22;
// Where a package's name stands, from its corner, as the viewer draws it,
// and how far past the corner lines keep from it.
const PACKAGE_NAME = { x: 10, y: 8, height: 18, size: 12.5, pad: 4, out: 8 };
// What each step down a label's list of places costs: little, so a place
// clear of other labels and lines wins however far down the list it is.
const RANK = 0.1;
// Directions, which double as box sides: a side's number is the direction
// that leaves the box through it (right, bottom, left, top).
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

const round = (n) => Number(n.toFixed(2));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const centreOf = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const pointBox = (p) => ({ x: p.x, y: p.y, width: 0, height: 0 });

function parsePath(d) {
  const n = (d.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g) || []).map(Number);
  const points = [];
  for (let i = 0; i + 1 < n.length; i += 2)
    points.push({ x: n[i], y: n[i + 1] });
  return points;
}
// The same text the layout writes, so unchanged geometry reads the same.
const pathOf = (points) =>
  points
    .map((p, i) => (i ? "L" : "M") + round(p.x) + " " + round(p.y))
    .join(" ");

// Drops repeated points and the middle of straight runs.
function simplify(points) {
  const out = [];
  const same = (a, b) => Math.abs(a - b) < 0.01;
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && same(last.x, p.x) && same(last.y, p.y)) continue;
    const before = out[out.length - 2];
    if (
      before &&
      ((same(before.x, last.x) && same(last.x, p.x)) ||
        (same(before.y, last.y) && same(last.y, p.y)))
    ) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

function segmentsOf(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) out.push([points[i - 1], points[i]]);
  return out;
}

// Whether an axis-aligned segment runs through the inside of a box, shrunk by
// inset (or grown, when inset is negative).
function crosses(a, b, box, inset) {
  const left = box.x + inset,
    right = box.x + box.width - inset,
    top = box.y + inset,
    bottom = box.y + box.height - inset;
  if (left >= right || top >= bottom) return false;
  return (
    Math.max(a.x, b.x) > left &&
    Math.min(a.x, b.x) < right &&
    Math.max(a.y, b.y) > top &&
    Math.min(a.y, b.y) < bottom
  );
}

function hits(points, boxes, skip) {
  for (let i = 1; i < points.length; i++)
    for (const box of boxes)
      if (!skip?.has(box.id) && crosses(points[i - 1], points[i], box, 1))
        return true;
  return false;
}

// Whether two rectangles come closer than gap.
function overlapping(a, b, gap = 0) {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

function rectTouchesSegment(r, a, b, gap) {
  return (
    Math.max(a.x, b.x) > r.x - gap &&
    Math.min(a.x, b.x) < r.x + r.width + gap &&
    Math.max(a.y, b.y) > r.y - gap &&
    Math.min(a.y, b.y) < r.y + r.height + gap
  );
}

// Sides run along y for left and right, along x for top and bottom.
const alongY = (side) => side % 2 === 0;
function sideRange(box, side) {
  return alongY(side)
    ? [box.y, box.y + box.height]
    : [box.x, box.x + box.width];
}
function portPoint(box, side, t) {
  if (side === 0) return { x: box.x + box.width, y: t };
  if (side === 1) return { x: t, y: box.y + box.height };
  if (side === 2) return { x: box.x, y: t };
  return { x: t, y: box.y };
}
// The side of box that faces other: across the wider of the two gaps.
function facing(box, other) {
  const gapX = Math.max(
    other.x - (box.x + box.width),
    box.x - (other.x + other.width),
  );
  const gapY = Math.max(
    other.y - (box.y + box.height),
    box.y - (other.y + other.height),
  );
  const a = centreOf(box),
    b = centreOf(other);
  if (gapX >= gapY) return b.x >= a.x ? 0 : 2;
  return b.y >= a.y ? 1 : 3;
}
// The side a route's end point lies on, or -1.
function sideOf(box, p) {
  for (let side = 0; side < 4; side++) {
    const t = alongY(side) ? p.y : p.x;
    const q = portPoint(box, side, t);
    const [lo, hi] = sideRange(box, side);
    if (
      Math.abs(q.x - p.x) < 1.5 &&
      Math.abs(q.y - p.y) < 1.5 &&
      t >= lo - 1 &&
      t <= hi + 1
    )
      return side;
  }
  return -1;
}
// The usable stretch of a side, kept clear of its rounded corners.
function sideSpan(box, side) {
  const [lo, hi] = sideRange(box, side);
  const inset = Math.min(16, (hi - lo) / 4);
  return [lo + inset, hi - inset];
}
// The margin a box keeps on one side: PAD, or less where the next box in
// front stands close, so that two boxes' margins and clearances never meet.
function padOf(box, side, boxes) {
  let room = Infinity;
  for (const o of boxes) {
    if (o.id === box.id) continue;
    if (alongY(side)) {
      if (
        o.y >= box.y + box.height + MARGIN ||
        o.y + o.height <= box.y - MARGIN
      )
        continue;
      const d =
        side === 0 ? o.x - (box.x + box.width) : box.x - (o.x + o.width);
      if (d >= 0) room = Math.min(room, d);
    } else {
      if (o.x >= box.x + box.width + MARGIN || o.x + o.width <= box.x - MARGIN)
        continue;
      const d =
        side === 1 ? o.y - (box.y + box.height) : box.y - (o.y + o.height);
      if (d >= 0) room = Math.min(room, d);
    }
  }
  return round(clamp(room / 2 - BUFFER - 2, 0, PAD));
}

// Takes out the small steps nudging leaves where a line's two ends sit
// nearly level: the run before or after a short jog moves onto the other's
// line, when it then runs through no box and along no other line. A line's
// first and last runs, which leave its ends, stay.
const JOG = 10;
function straighten(points, boxes, others) {
  const p = points.map((q) => ({ ...q }));
  const clear = (a, b) =>
    !boxes.some((box) => crosses(a, b, box, -2)) &&
    !others.some(([c, d]) => alongside(a, b, c, d));
  for (let i = 1; i + 2 < p.length; i++) {
    const a = p[i],
      b = p[i + 1];
    const upright = Math.abs(a.x - b.x) < 0.01;
    const length = upright ? Math.abs(a.y - b.y) : Math.abs(a.x - b.x);
    if (length < 0.01 || length >= JOG) continue;
    const axis = upright ? "y" : "x";
    // The run before onto the run after's line, or the other way round.
    for (const [from, to, at] of [
      [i - 1, i, b[axis]],
      [i + 1, i + 2, a[axis]],
    ]) {
      if (from < 1 || to > p.length - 2) continue;
      const moved = [
        p[from - 1],
        { ...p[from], [axis]: at },
        { ...p[to], [axis]: at },
        p[to + 1],
      ];
      if (!moved.every((q, k) => k === 0 || clear(moved[k - 1], q))) continue;
      p[from][axis] = at;
      p[to][axis] = at;
      return straighten(simplify(p), boxes, others);
    }
  }
  return p;
}

// Whether an upright and a level segment cross, inside both.
function crossingAt(a, b, c, d) {
  const flat = Math.abs(a.y - b.y) < 0.01,
    other = Math.abs(c.y - d.y) < 0.01;
  if (flat === other) return false;
  const [h1, h2, v1, v2] = flat ? [a, b, c, d] : [c, d, a, b];
  const x = v1.x,
    y = h1.y;
  return (
    x > Math.min(h1.x, h2.x) + 1 &&
    x < Math.max(h1.x, h2.x) - 1 &&
    y > Math.min(v1.y, v2.y) + 1 &&
    y < Math.max(v1.y, v2.y) - 1
  );
}

// The lines a run of points crosses; a package's outline, a track a line
// may cross, is not one (`outlines` counts those instead).
function crossingsOf(points, others, outlines = false) {
  let n = 0;
  for (let k = 1; k < points.length; k++)
    for (const s of others)
      if (
        !s.outline === !outlines &&
        crossingAt(points[k - 1], points[k], s[0], s[1])
      )
        n++;
  return n;
}
// How many lines a segment lies along.
function alongOf(a, b, others) {
  let n = 0;
  for (const [c, d] of others) if (alongside(a, b, c, d)) n++;
  return n;
}
// How far a run of points lies beside other lines, less than a nudge away.
function besideOf(points, others) {
  let n = 0;
  for (let k = 1; k < points.length; k++)
    for (const [c, d] of others) n += besideFor(points[k - 1], points[k], c, d);
  return n;
}

// Moves a run of a line that lies along another (where the router left
// them on one track, or a few pixels apart for long) onto a free track
// beside it, a nudge or more away, when the runs either side keep their way
// and it then runs through no box and along no other line. A line's first
// and last runs, which leave its ends, stay.
const NUDGE = 16;
function separate(points, boxes, others) {
  const p = points.map((q) => ({ ...q }));
  const clear = (a, b, gap) =>
    !boxes.some((box) => crosses(a, b, box, -2)) &&
    !others.some(([c, d]) => alongside(a, b, c, d, gap));
  for (let i = 1; i + 2 < p.length; i++) {
    const a = p[i],
      b = p[i + 1];
    const along = others.some(([c, d]) => alongside(a, b, c, d));
    if (!along && !others.some(([c, d]) => besideFor(a, b, c, d) > BESIDE))
      continue;
    const axis = Math.abs(a.x - b.x) < 0.01 ? "x" : "y";
    const was = [p[i - 1], a, b, p[i + 2]];
    const before = {
      crossings: crossingsOf(was, others),
      beside: besideOf(was, others),
    };
    // Of the free tracks, the one whose runs cross the fewest lines, then
    // lie beside the least of them.
    let best = null;
    // Where no whole track is free, a run on another line's track moves a
    // few pixels off it, between the lines there: lines that close still
    // read as two.
    const shifts = [1, -1, 2, -2, 3, -3].map((n) => n * NUDGE);
    if (along) shifts.push(6, -6, 5, -5, 4, -4);
    for (const shift of shifts) {
      const narrow = Math.abs(shift) < NUDGE;
      if (best && narrow) break;
      const moved = [
        p[i - 1],
        { ...a, [axis]: a[axis] + shift },
        { ...b, [axis]: b[axis] + shift },
        p[i + 2],
      ];
      // The runs either side keep their way, and some length: a pad for
      // one that leaves an end, so its marker sits clear of the bend.
      const keeps = (from, was, to, least) =>
        Math.sign(to[axis] - from[axis]) ===
          Math.sign(was[axis] - from[axis]) &&
        Math.abs(to[axis] - from[axis]) >= least;
      if (
        !keeps(p[i - 1], a, moved[1], i === 1 ? PAD : 6) ||
        !keeps(p[i + 2], b, moved[2], i + 2 === p.length - 1 ? PAD : 6)
      )
        continue;
      // The moved run clear; the runs either side through no box, and
      // along no more lines than before (they may lie on the same track).
      // A narrow move keeps as far from every other line as it moved.
      if (
        !clear(moved[1], moved[2], narrow ? Math.abs(shift) - 0.5 : undefined)
      )
        continue;
      if (
        [0, 2].some(
          (k) =>
            boxes.some((box) => crosses(moved[k], moved[k + 1], box, -2)) ||
            alongOf(moved[k], moved[k + 1], others) >
              alongOf(was[k], was[k + 1], others),
        )
      )
        continue;
      const crossings = crossingsOf(moved, others),
        beside = besideOf(moved, others),
        borders = crossingsOf(moved, others, true);
      if (
        !best ||
        crossings < best.crossings ||
        (crossings === best.crossings &&
          (beside < best.beside ||
            (beside === best.beside && borders < best.borders)))
      )
        best = { moved, crossings, beside, borders };
    }
    // A run on another line's track always moves; one only near it, when
    // that lies beside less and crosses no more.
    if (
      best &&
      (along ||
        (best.crossings <= before.crossings && best.beside < before.beside))
    ) {
      p[i] = best.moved[1];
      p[i + 1] = best.moved[2];
    }
  }
  return stepAside(
    stepAside(p, boxes, others).reverse(),
    boxes,
    others,
  ).reverse();
}

// A line's first run, where it lies a little way from another's for long
// (two ends a few pixels apart on one side), steps onto a free track just
// past its end, a nudge or more away: two bends, rather than two lines that
// read as one.
const BESIDE = 96;
const STEP = 24;
function stepAside(p, boxes, others) {
  if (p.length < 3) return p;
  const [end, corner, next] = p;
  const level = Math.abs(end.y - corner.y) < 0.01;
  const run = level ? "x" : "y",
    across = level ? "y" : "x";
  const length = Math.abs(corner[run] - end[run]);
  if (length < STEP + BESIDE) return p;
  const lies = others.some(([c, d]) => besideFor(end, corner, c, d) > BESIDE);
  if (!lies) return p;
  const at = (r, a) => (run === "x" ? { x: r, y: a } : { x: a, y: r });
  const jog = end[run] + Math.sign(corner[run] - end[run]) * STEP;
  const clear = (a, b) =>
    !boxes.some((box) => crosses(a, b, box, -2)) &&
    !others.some(([c, d]) => besideFor(a, b, c, d) > 4);
  // The run after the corner keeps a pad where it is the line's last.
  const least = p.length === 3 ? PAD : 6;
  const before = crossingsOf([end, corner, next], others);
  let best = null;
  for (const shift of [1, -1, 2, -2, 3, -3].map((n) => n * NUDGE)) {
    const track = end[across] + shift;
    const moved = [
      end,
      at(jog, end[across]),
      at(jog, track),
      at(corner[run], track),
      next,
    ];
    // The run after the corner keeps its way, and some length.
    if (
      Math.sign(next[across] - track) !==
        Math.sign(next[across] - corner[across]) ||
      Math.abs(next[across] - track) < least
    )
      continue;
    // The short stub left at the end stays beside the other line's.
    if (
      boxes.some((box) => crosses(moved[0], moved[1], box, -2)) ||
      !moved.every((q, k) => k < 2 || clear(moved[k - 1], q))
    )
      continue;
    const crossings = crossingsOf(moved, others) - before;
    if (!best || crossings < best.crossings) best = { moved, crossings };
  }
  // A step that crosses more than one more line costs more than it clears.
  return best && best.crossings <= 1 ? [...best.moved, ...p.slice(3)] : p;
}

// How far two axis-aligned segments run along each other, less than a nudge
// apart: 0 when they do not.
function besideFor(a, b, c, d) {
  const flat = Math.abs(a.y - b.y) < 0.01,
    other = Math.abs(c.y - d.y) < 0.01;
  if (flat !== other) return 0;
  const [u, v] = flat ? ["x", "y"] : ["y", "x"];
  if (Math.abs(a[v] - c[v]) >= NUDGE) return 0;
  return Math.max(
    0,
    Math.min(Math.max(a[u], b[u]), Math.max(c[u], d[u])) -
      Math.max(Math.min(a[u], b[u]), Math.min(c[u], d[u])),
  );
}

// Whether two axis-aligned segments run along each other, nearer than a
// nudge apart, for more than a few pixels.
function alongside(a, b, c, d, gap = 8) {
  const flat = Math.abs(a.y - b.y) < 0.01,
    other = Math.abs(c.y - d.y) < 0.01;
  if (flat !== other) return false;
  const [u, v] = flat ? ["x", "y"] : ["y", "x"];
  const overlap =
    Math.min(Math.max(a[u], b[u]), Math.max(c[u], d[u])) -
    Math.max(Math.min(a[u], b[u]), Math.min(c[u], d[u]));
  return overlap > 4 && Math.abs(a[v] - c[v]) < gap;
}

/**
 * The walls of `packages`' borders, each a thin box, broken by a door on
 * each side its lines cross: one for the lines it shares with each other
 * package (or with the open canvas), wide enough for them to run apart,
 * where their own ends lie along that side. `jobs` are the lines to route,
 * each with its `ends` (boxes, or points where a tree's lines meet).
 */
function packageWalls(packages, names, jobs) {
  const regions = packages.filter((p) => p.members?.length && p.width > 0);
  if (!regions.length) return [];
  const owner = new Map();
  regions.forEach((p, i) => p.members.forEach((id) => owner.set(id, i)));
  const inside = (r, q) =>
    q.x > r.x && q.x < r.x + r.width && q.y > r.y && q.y < r.y + r.height;
  const packageOf = (end) =>
    end.id !== undefined && owner.has(end.id)
      ? owner.get(end.id)
      : regions.findIndex((r) => inside(r, centreOf(end)));
  // The lines through each side of each package, by what is beyond.
  const doors = regions.map(() => [[], [], [], []]);
  for (const job of jobs) {
    if (!job.ends) continue;
    const [a, b] = job.ends;
    const pa = packageOf(a),
      pb = packageOf(b);
    if (pa === pb) continue;
    for (const [here, there, end, other] of [
      [pa, pb, a, b],
      [pb, pa, b, a],
    ]) {
      if (here < 0) continue;
      const side = facing(regions[here], other);
      const along = alongY(side) ? centreOf(end).y : centreOf(end).x;
      const doorsHere = doors[here][side];
      const door = doorsHere.find((d) => d.to === there);
      if (door) door.at.push(along);
      else doorsHere.push({ to: there, at: [along] });
    }
  }
  const walls = [];
  const THICK = 2;
  regions.forEach((r, i) => {
    const name = names[packages.indexOf(r)];
    for (let side = 0; side < 4; side++) {
      const lo0 = alongY(side) ? r.y : r.x,
        hi0 = alongY(side) ? r.y + r.height : r.x + r.width;
      // A door on the top keeps clear of the package's name.
      const lo =
        side === 3 && name ? Math.max(lo0, name.x + name.width + BUFFER) : lo0;
      const hi = hi0;
      const gaps = doors[i][side]
        .map((d) => {
          const width = Math.max(48, d.at.length * 20 + BUFFER * 4);
          const middle = d.at.reduce((sum, v) => sum + v, 0) / d.at.length;
          return { middle, width };
        })
        .sort((m, n) => m.middle - n.middle);
      // Doors kept apart and within the side, or the side left open.
      let cursor = lo;
      for (const g of gaps) {
        g.from = Math.max(cursor, g.middle - g.width / 2);
        g.to = g.from + g.width;
        cursor = g.to + BUFFER * 2;
      }
      if (gaps.length && gaps.at(-1).to > hi) {
        let end = hi;
        for (const g of [...gaps].reverse()) {
          if (g.to > end) {
            g.to = end;
            g.from = end - g.width;
          }
          end = g.from - BUFFER * 2;
        }
        if (gaps[0].from < lo) continue;
      }
      let from = lo0;
      const pieces = [];
      for (const g of gaps) {
        pieces.push([from, g.from]);
        from = g.to;
      }
      pieces.push([from, hi0]);
      for (const [a, b] of pieces) {
        if (b - a < 1) continue;
        walls.push(
          alongY(side)
            ? {
                x: (side === 0 ? r.x + r.width : r.x) - THICK / 2,
                y: a,
                width: THICK,
                height: b - a,
              }
            : {
                x: a,
                y: (side === 1 ? r.y + r.height : r.y) - THICK / 2,
                width: b - a,
                height: THICK,
              },
        );
      }
    }
  });
  return walls;
}

/**
 * Routes again the lines (of `jobs`, routed as `routes`) that went where a
 * package's border should have kept them out: a line between two elements
 * of one package that runs outside it, out through a door kept for other
 * lines and back; and a line through a package neither of its ends is in.
 * Each is routed on its own, the packages it may not enter closed.
 */
function keepToPackages(routes, jobs, packages, shapes) {
  const regions = packages.filter((p) => p.members?.length && p.width > 0);
  if (!regions.length) return;
  const owner = new Map();
  regions.forEach((p, i) => p.members.forEach((id) => owner.set(id, i)));
  const within = (r, q) =>
    q.x >= r.x - 1 &&
    q.x <= r.x + r.width + 1 &&
    q.y >= r.y - 1 &&
    q.y <= r.y + r.height + 1;
  // Whether a route runs into a region's inside, not along its border.
  const enters = (points, r) =>
    points.slice(1).some((b, n) => {
      const a = points[n];
      const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
      const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      return (
        x1 > r.x + 2 &&
        x0 < r.x + r.width - 2 &&
        y1 > r.y + 2 &&
        y0 < r.y + r.height - 2
      );
    });
  // A region closed a buffer outside its border: the room between a box
  // and its package's border is less than the router keeps on both sides.
  const THICK = 2;
  const closedAround = (p) => {
    const r = {
      x: p.x - BUFFER,
      y: p.y - BUFFER,
      width: p.width + BUFFER * 2,
      height: p.height + BUFFER * 2,
    };
    return [
      { x: r.x, y: r.y - THICK, width: r.width, height: THICK },
      { x: r.x, y: r.y + r.height, width: r.width, height: THICK },
      { x: r.x - THICK, y: r.y, width: THICK, height: r.height },
      { x: r.x + r.width, y: r.y, width: THICK, height: r.height },
    ];
  };
  jobs.forEach((job, k) => {
    const points = routes[k];
    if (job.tree || !job.ends || !points) return;
    const own = job.ends.map((e) => owner.get(e.id));
    const foreign = regions.filter((_, i) => !own.includes(i));
    let boxes, fits;
    if (own[0] !== undefined && own[0] === own[1]) {
      const r = regions[own[0]];
      if (points.every((q) => within(r, q))) return;
      boxes = [...shapes, ...closedAround(r)];
      fits = (q) => q.every((point) => within(r, point));
    } else {
      if (!foreign.some((r) => enters(points, r))) return;
      // Its own packages open, the others walled all round (walls, not one
      // solid box: the router lets lines through a shape that holds others).
      boxes = [...shapes, ...foreign.flatMap(closedAround)];
      fits = (q) => !foreign.some((r) => enters(q, r));
    }
    const again = routeAll({ boxes, connectors: [job] })?.[0];
    if (again && fits(again)) routes[k] = again;
  });
}

/**
 * Routes again, held to the side of its box that faces the other, each line
 * (of `jobs`, routed as `routes` round `obstacles`) that leaves a box from
 * another side it was offered (a foreign key's row offers both, when
 * something stands between the tables), and keeps the new route when it is
 * not much longer and crosses at most one more line: a crossing reads
 * better than a line wrapped round its own table.
 */
function nearerEnds(routes, jobs, obstacles) {
  const lengthOf = (p) => {
    let n = 0;
    for (let i = 1; i < p.length; i++)
      n += Math.abs(p[i].x - p[i - 1].x) + Math.abs(p[i].y - p[i - 1].y);
    return n;
  };
  const segments = routes.map((p) => (p ? segmentsOf(p) : []));
  // The side of `box` that faces `other`: for a row's end, left or right.
  const nearSide = (box, other, sides) => {
    if ([...sides].every((side) => side === 0 || side === 2)) {
      if (other.x >= box.x + box.width) return 0;
      if (other.x + other.width <= box.x) return 2;
      return -1;
    }
    return facing(box, other);
  };
  jobs.forEach((job, k) => {
    const points = routes[k];
    if (job.tree || !job.ends || !points) return;
    const ends = [job.from, job.to];
    let changed = false;
    [0, 1].forEach((i) => {
      const end = ends[i];
      if (!end?.pins) return;
      const sides = new Set(end.pins.map((pin) => pin.side));
      if (sides.size < 2) return;
      const box = job.ends[i],
        other = job.ends[1 - i];
      const near = nearSide(box, other, sides);
      if (near < 0 || !sides.has(near)) return;
      const at = i ? points.at(-1) : points[0];
      const used = end.pins.reduce((best, pin) =>
        Math.hypot(pin.x - at.x, pin.y - at.y) <
        Math.hypot(best.x - at.x, best.y - at.y)
          ? pin
          : best,
      ).side;
      if (used === near) return;
      ends[i] = {
        ...end,
        key: end.key + "\u0000near",
        pins: end.pins.filter((pin) => pin.side === near),
      };
      changed = true;
    });
    if (!changed) return;
    const q = routeAll({
      boxes: obstacles,
      connectors: [{ ...job, from: ends[0], to: ends[1] }],
    })?.[0];
    if (!q || lengthOf(q) > lengthOf(points) * 1.3 + 40) return;
    const others = segments.filter((_, j) => j !== k).flat();
    if (crossingsOf(q, others) > crossingsOf(points, others) + 1) return;
    if (segmentsOf(q).some(([a, b]) => alongOf(a, b, others))) return;
    routes[k] = q;
    segments[k] = segmentsOf(q);
  });
}

/**
 * A gathered tree's branch reaching the gathering line and running along it
 * to the junction, rather than turning beside it: the router keeps lines
 * that touch end to end apart, which here would split the tree's bus.
 */
function ontoBus(points, tree, boxes) {
  const [junction] = tree.trunk;
  const across = alongY(tree.side);
  const n = points.length;
  if (n !== 4) return points;
  const [start, , , end] = points;
  if (Math.abs(end.x - junction.x) > 0.5 || Math.abs(end.y - junction.y) > 0.5)
    return points;
  const bend = across
    ? { x: junction.x, y: start.y }
    : { x: start.x, y: junction.y };
  const turned = simplify([start, bend, junction]);
  const clear = segmentsOf(turned).every(
    ([a, b]) => !boxes.some((o) => crosses(a, b, o, 1)),
  );
  return clear ? turned : points;
}

/**
 * Where a generalization tree's branches gather, when its subtypes all stand
 * beyond the side of the supertype it leaves from: just past the subtypes'
 * nearest edge, level with their middle, clear of every box. Null where
 * they do not, or where gathering would save little.
 */
function gatherPoint(box, side, subtypes, junction, boxes) {
  if (subtypes.length < 2 || subtypes.some((b) => !b)) return null;
  const across = alongY(side);
  const beyond = (b) =>
    side === 0
      ? b.x >= box.x + box.width + GATHER * 2
      : side === 1
        ? b.y >= box.y + box.height + GATHER * 2
        : side === 2
          ? b.x + b.width <= box.x - GATHER * 2
          : b.y + b.height <= box.y - GATHER * 2;
  if (!subtypes.every(beyond)) return null;
  const centres = subtypes.map(centreOf);
  const middle = (key) =>
    [...centres.map((c) => c[key])].sort((a, b) => a - b)[
      Math.floor(centres.length / 2)
    ];
  const point = across
    ? {
        x:
          side === 0
            ? Math.min(...subtypes.map((b) => b.x)) - GATHER
            : Math.max(...subtypes.map((b) => b.x + b.width)) + GATHER,
        y: middle("y"),
      }
    : {
        x: middle("x"),
        y:
          side === 1
            ? Math.min(...subtypes.map((b) => b.y)) - GATHER
            : Math.max(...subtypes.map((b) => b.y + b.height)) + GATHER,
      };
  point.x = round(point.x);
  point.y = round(point.y);
  // Each subtype reaches the gathering line straight, past no other box.
  const reaches = subtypes.every((b, i) => {
    const from = across
      ? { x: side === 0 ? b.x : b.x + b.width, y: centres[i].y }
      : { x: centres[i].x, y: side === 1 ? b.y : b.y + b.height };
    const to = across ? { x: point.x, y: from.y } : { x: from.x, y: point.y };
    return !boxes.some((o) => o !== b && crosses(from, to, o, -BUFFER));
  });
  if (!reaches) return null;
  if (
    Math.abs(point.x - junction.x) + Math.abs(point.y - junction.y) <
    GATHER_GAIN
  )
    return null;
  // Clear of every box's margin and the router's clearance round it: a
  // point within them is inside the router's shape, and its line leaves it
  // straight through the box.
  const room = PAD + BUFFER;
  const clear = boxes.every(
    (b) =>
      !(
        point.x > b.x - room &&
        point.x < b.x + b.width + room &&
        point.y > b.y - room &&
        point.y < b.y + b.height + room
      ),
  );
  return clear ? point : null;
}

// A line of one or two bends from one end to the other, for the moment
// before the router has loaded.
function elbow(from, to) {
  if (alongY(from.side ?? 0))
    return simplify([
      from,
      { x: (from.x + to.x) / 2, y: from.y },
      { x: (from.x + to.x) / 2, y: to.y },
      to,
    ]);
  return simplify([
    from,
    { x: from.x, y: (from.y + to.y) / 2 },
    { x: to.x, y: (from.y + to.y) / 2 },
    to,
  ]);
}

function regionAround(points, boxes, pad) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const b of [...points.map(pointBox), ...boxes]) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  return {
    x0: round(x0 - pad),
    y0: round(y0 - pad),
    x1: round(x1 + pad),
    y1: round(y1 + pad),
  };
}

// A self-relation's loop round one corner of its box. The k-th loop on a box
// stands a little further out than the one before.
function selfLoop(box, k, boxes) {
  const a = Math.min(16 + 12 * k, box.width / 2, box.height / 2);
  const r = 20 + 10 * k;
  const loopAt = (corner) => {
    const sx = corner === 0 || corner === 1 ? 1 : -1;
    const sy = corner === 1 || corner === 2 ? 1 : -1;
    const kx = sx > 0 ? box.x + box.width : box.x;
    const ky = sy > 0 ? box.y + box.height : box.y;
    const points = [
      { x: kx, y: ky - sy * a },
      { x: kx + sx * r, y: ky - sy * a },
      { x: kx + sx * r, y: ky + sy * r },
      { x: kx - sx * a, y: ky + sy * r },
      { x: kx - sx * a, y: ky },
    ].map((p) => ({ x: round(p.x), y: round(p.y) }));
    return { points, sides: [sx > 0 ? 0 : 2, sy > 0 ? 1 : 3] };
  };
  // Top right first, as the layout draws them, then the corners with room.
  for (const corner of [0, 1, 3, 2]) {
    const loop = loopAt(corner);
    const area = regionAround(loop.points, [], MARGIN);
    const clear = !boxes.some(
      (o) =>
        o.id !== box.id &&
        overlapping(
          {
            x: area.x0,
            y: area.y0,
            width: area.x1 - area.x0,
            height: area.y1 - area.y0,
          },
          o,
        ),
    );
    if (clear) return loop;
  }
  return loopAt(0);
}

// Label candidates beside a route's segments, longest segment first and from
// its middle outward, above or right of the line before below or left.
function nameCandidates(label, routes) {
  const segments = routes
    .flatMap(segmentsOf)
    .map(([a, b]) => ({
      a,
      b,
      length: Math.abs(b.x - a.x) + Math.abs(b.y - a.y),
    }))
    .filter((s) => s.length > 0)
    .sort((s, t) => t.length - s.length);
  // A name reads as its line's above a level run, where one is long enough
  // to carry it; beside an upright one it may be taken for a line beside.
  const carries = (s) =>
    Math.abs(s.a.y - s.b.y) < 0.01 && s.length >= label.width + 16;
  segments.sort((s, t) => carries(t) - carries(s));
  const out = [];
  for (const { a, b, length } of segments) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const ux = Math.sign(b.x - a.x),
      uy = Math.sign(b.y - a.y);
    for (let n = 0; n < 41; n++) {
      const offset = n === 0 ? 0 : (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 8;
      if (Math.abs(offset) > length / 2) break;
      const x = mid.x + ux * offset,
        y = mid.y + uy * offset;
      if (uy === 0)
        out.push(
          { x: x - label.width / 2, y: y - label.height - 4 },
          { x: x - label.width / 2, y: y + 4 },
        );
      else
        out.push(
          { x: x + 6, y: y - label.height / 2 },
          { x: x - label.width - 6, y: y - label.height / 2 },
        );
    }
  }
  return out;
}

// A count's candidates near its end of the route, as the layout offers them:
// beside the end itself, then beside the first stretch of the route.
function endCandidates(label, points) {
  const endpoint = points[0];
  const candidates = [];
  for (const x of [endpoint.x + 4, endpoint.x - label.width - 4])
    for (const y of [endpoint.y + 4, endpoint.y - label.height - 4])
      candidates.push({ x, y, score: label.width / 2 + label.height / 2 + 24 });
  let traveled = 0;
  for (let i = 1; i < points.length && traveled < 260; i++) {
    const a = points[i - 1],
      b = points[i],
      dx = Math.sign(b.x - a.x),
      dy = Math.sign(b.y - a.y),
      length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    for (let d = 10; d < Math.min(length, 260 - traveled); d += 8) {
      const x = a.x + dx * d,
        y = a.y + dy * d;
      if (dx) {
        const left = dx > 0 ? x : x - label.width;
        candidates.push(
          { x: left, y: y - label.height - 3, score: traveled + d + 4 },
          { x: left, y: y + 3, score: traveled + d + 6 },
        );
      } else
        candidates.push(
          { x: x + 4, y: y - label.height / 2, score: traveled + d + 12 },
          {
            x: x - label.width - 4,
            y: y - label.height / 2,
            score: traveled + d + 14,
          },
        );
    }
    traveled += length;
  }
  return candidates
    .filter(
      (c) =>
        Math.abs(c.x + label.width / 2 - endpoint.x) +
          Math.abs(c.y + label.height / 2 - endpoint.y) <=
        80,
    )
    .sort((a, b) => a.score - b.score);
}

// A name as wide as the viewer draws its text (13px), and a margin, where
// the layout gave it more: it then stands as near its line as its place
// says. Its middle stays.
const NAME_SIZE = 13;
const NAME_MARGIN = 6;
function fitted(label) {
  if (label.kind !== "name" || typeof label.text !== "string") return {};
  const width = Math.ceil(
    Math.max(...label.text.split("\n").map((t) => textWidth(t, NAME_SIZE))) +
      2 * NAME_MARGIN,
  );
  if (width >= label.width) return {};
  return {
    width,
    ...(typeof label.x === "number"
      ? { x: round(label.x + (label.width - width) / 2) }
      : {}),
  };
}

const CELL = 160;
// Places each task's labels on its new routes. A label must keep clear of
// the boxes and the labels placed before it, and, where it can, of every
// route; failing that, of its own route; failing that, of the boxes alone.
function placeLabels(tasks, boxes, fixedLabels, allSegments) {
  // The routes' segments, and the boxes and labels placed, by the cells of a
  // grid they cover, so a candidate looks only at those near it.
  const cells = (x0, y0, x1, y1, visit) => {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++)
        visit(cx + "," + cy);
  };
  const index = () => {
    const grid = new Map();
    const items = [];
    const add = (item, x0, y0, x1, y1) => {
      const k = items.push(item) - 1;
      cells(x0, y0, x1, y1, (key) => {
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(k);
      });
    };
    const near = (r) => {
      const found = new Set();
      cells(r.x - 2, r.y - 2, r.x + r.width + 2, r.y + r.height + 2, (key) => {
        for (const k of grid.get(key) || []) found.add(k);
      });
      return [...found].map((k) => items[k]);
    };
    return { add, near };
  };
  const lines = index();
  for (const s of allSegments) {
    const [a, b] = s;
    lines.add(
      s,
      Math.min(a.x, b.x),
      Math.min(a.y, b.y),
      Math.max(a.x, b.x),
      Math.max(a.y, b.y),
    );
  }
  const segmentsNear = lines.near;
  const placed = index();
  const take = (r) => placed.add(r, r.x, r.y, r.x + r.width, r.y + r.height);
  for (const r of [...boxes, ...fixedLabels]) take(r);
  const boxIndex = index();
  for (const r of boxes)
    boxIndex.add(r, r.x, r.y, r.x + r.width, r.y + r.height);
  for (const names of [true, false])
    for (const task of tasks) {
      const own = task.routes.flatMap(segmentsOf);
      for (const label of task.labels) {
        if ((label.kind === "name") !== names) continue;
        const candidates = names
          ? nameCandidates(label, task.nameRoutes)
          : endCandidates(
              label,
              label.kind === "target"
                ? task.routes[0].slice().reverse()
                : task.routes[0],
            );
        const fits = (c, tier) => {
          const r = {
            x: c.x,
            y: c.y,
            width: label.width,
            height: label.height,
          };
          const others = tier < 3 ? placed.near(r) : boxIndex.near(r);
          if (others.some((o) => overlapping(r, o, 2))) return false;
          if (tier < 2 && own.some(([a, b]) => rectTouchesSegment(r, a, b, 1)))
            return false;
          if (
            tier < 1 &&
            segmentsNear(r).some(([a, b]) => rectTouchesSegment(r, a, b, 1))
          )
            return false;
          return true;
        };
        // The cheapest place: never on a box; then as few labels, other
        // routes and stretches of its own route under it as can be, and as
        // near its first choice.
        let chosen = null,
          lowest = Infinity;
        for (let rank = 0; rank < candidates.length; rank++) {
          // Nothing further down can beat what is found: its rank alone costs more.
          if (rank * RANK >= lowest) break;
          const c = candidates[rank];
          const r = {
            x: c.x,
            y: c.y,
            width: label.width,
            height: label.height,
          };
          if (boxIndex.near(r).some((o) => overlapping(r, o, 2))) continue;
          let cost = rank * RANK;
          for (const o of placed.near(r)) if (overlapping(r, o, 2)) cost += 400;
          for (const [a, b] of segmentsNear(r))
            if (rectTouchesSegment(r, a, b, 1)) cost += 120;
          for (const [a, b] of own)
            if (rectTouchesSegment(r, a, b, 1)) cost += 60;
          if (cost < lowest) {
            lowest = cost;
            chosen = c;
          }
        }
        if (!chosen)
          for (let tier = 0; tier < 4 && !chosen; tier++)
            chosen = candidates.find((c) => fits(c, tier)) || null;
        chosen ||= candidates[0] || { x: label.x, y: label.y };
        label.x = round(chosen.x);
        label.y = round(chosen.y);
        take(label);
      }
    }
}

// The room a line takes in a channel between two boxes: its own lane, as
// the router spaces parallel lines, and so the least a channel of n lines
// needs is (n + 1) lanes.
const LANE = 16;
// Less short of its room than this, a channel is left as it is.
const LANE_SLACK = 8;

/**
 * Where the elements of a routed `scene` go so that each channel between two
 * boxes is wide enough for the lines that run along it, each in its own lane:
 * a channel too narrow moves everything past it (right of an upright one,
 * below a level one) further on, as a column or a row is let in. Null when
 * every channel has room.
 */
export function widerChannels(scene) {
  const boxes = scene.nodes;
  const segments = [];
  const add = (paths) => {
    for (const d of paths || []) {
      const p = parsePath(d);
      for (let i = 1; i < p.length; i++) segments.push([p[i - 1], p[i]]);
    }
  };
  for (const g of scene.generalizationGroups || []) add(g.paths);
  for (const e of scene.edges) add(e.branchPaths || e.paths);
  const shifts = [0, 1].map((axis) => {
    // axis 0: upright segments in channels between boxes left and right;
    // axis 1: level segments between boxes above and below.
    const [u, v] = axis ? ["y", "x"] : ["x", "y"];
    const [size, span] = axis ? ["height", "width"] : ["width", "height"];
    const channels = new Map();
    for (const [a, b] of segments) {
      if (Math.abs(a[u] - b[u]) > 0.5 || Math.abs(a[v] - b[v]) < 1) continue;
      const at = a[u],
        lo = Math.min(a[v], b[v]),
        hi = Math.max(a[v], b[v]);
      let before = null,
        after = null;
      for (const n of boxes) {
        if (n[v] >= hi || n[v] + n[span] <= lo) continue;
        if (
          n[u] + n[size] <= at &&
          (!before || n[u] + n[size] > before[u] + before[size])
        )
          before = n;
        if (n[u] >= at && (!after || n[u] < after[u])) after = n;
      }
      if (!before || !after) continue;
      // The lines that run up to the boxes lined up at one place share one
      // channel, as narrow as the nearest box before it leaves it.
      const key = Math.round(after[u]);
      const channel = channels.get(key) || {
        from: -Infinity,
        to: after[u],
        lanes: new Set(),
      };
      channel.from = Math.max(channel.from, before[u] + before[size]);
      channel.lanes.add(Math.round(at));
      channels.set(key, channel);
    }
    const cuts = [];
    for (const c of channels.values()) {
      // Only the lanes within its narrowest part, which sets its width.
      const lanes = [...c.lanes].filter((x) => x > c.from && x < c.to).length;
      const short = (lanes + 1) * LANE - (c.to - c.from);
      if (short > LANE_SLACK) cuts.push({ at: c.to, by: Math.ceil(short) });
    }
    // Where several channels end at one place, the widest need sets it.
    const by = new Map();
    for (const c of cuts) by.set(c.at, Math.max(by.get(c.at) || 0, c.by));
    return [...by].sort((m, n) => m[0] - n[0]);
  });
  if (!shifts[0].length && !shifts[1].length) return null;
  const moved = (at, cuts) =>
    cuts.reduce((sum, [from, by]) => (at >= from - 0.5 ? sum + by : sum), 0);
  return Object.fromEntries(
    boxes.map((n) => [
      n.id,
      [n.x + moved(n.x, shifts[0]), n.y + moved(n.y, shifts[1])],
    ]),
  );
}

/** Every element's current top-left corner, keyed by its id. */
export function positionsOf(scene) {
  return Object.fromEntries(scene.nodes.map((n) => [n.id, [n.x, n.y]]));
}

/**
 * A new scene with the elements at `positions` ({ id: [x, y] }, top-left;
 * the others where they are) and every relation routed again. With
 * `options.keep`, relations keep their routes where they still fit, and only
 * those a move disturbs or that have no route are routed. When anything would sit
 * above or left of the padding, the whole scene shifts, and `offset` says by
 * how much. Load the router first (router.mjs's loadRouter); until it has
 * loaded, lines are drawn as plain elbows.
 */
export function arrangeScene(scene, positions = {}, options = {}) {
  positions = positions || {};
  const target = new Map();
  for (const n of scene.nodes) {
    const p = positions[n.id];
    target.set(n.id, p ? (Array.isArray(p) ? p : [p.x, p.y]) : [n.x, n.y]);
  }

  const moved = new Set();
  const nodes = scene.nodes.map((n) => {
    const [x, y] = target.get(n.id);
    if (Math.abs(x - n.x) < 0.005 && Math.abs(y - n.y) < 0.005) return n;
    moved.add(n.id);
    return { ...n, x: round(x), y: round(y) };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const boxes = nodes;
  // A package's region follows its elements: round them, with room for its
  // name above them.
  let packages = (scene.packages || []).map((p) => {
    const own = (p.members || []).map((id) => byId.get(id)).filter(Boolean);
    if (!own.length) return p;
    const px0 = Math.min(...own.map((n) => n.x)) - PACKAGE_MARGIN,
      py0 = Math.min(...own.map((n) => n.y)) - PACKAGE_MARGIN - PACKAGE_HEADER,
      px1 = Math.max(...own.map((n) => n.x + n.width)) + PACKAGE_MARGIN,
      py1 = Math.max(...own.map((n) => n.y + n.height)) + PACKAGE_MARGIN;
    return {
      ...p,
      x: round(px0),
      y: round(py0),
      width: round(px1 - px0),
      height: round(py1 - py0),
    };
  });
  // Each package's name, from past its corner, so a line kept clear of it
  // runs clear of the border too.
  const names = packages.map((p) => ({
    x: p.x - PACKAGE_NAME.out,
    y: p.y - PACKAGE_NAME.out,
    width:
      PACKAGE_NAME.out +
      PACKAGE_NAME.x +
      textWidth(p.name, PACKAGE_NAME.size, true) +
      PACKAGE_NAME.pad,
    height: PACKAGE_NAME.out + PACKAGE_NAME.y + PACKAGE_NAME.height,
  }));
  const groups = scene.generalizationGroups || [];
  // Which of a member edge's paths belongs to which group: the layout writes
  // them in the order of the groups.
  const membership = new Map();
  for (const g of groups)
    for (const id of g.memberIds) {
      if (!membership.has(id)) membership.set(id, []);
      membership.get(id).push({ group: g, index: membership.get(id).length });
    }
  const edgesById = new Map(scene.edges.map((e) => [e.id, e]));

  // Decide what to re-route.
  const partial = options.keep;
  const plain = [];
  // A relation drawn along another's line (one that joins the same two
  // rows) takes that line again, wherever it goes.
  const followers = [];
  for (const edge of scene.edges) {
    if (membership.has(edge.id)) continue;
    if (edge.follows && edgesById.has(edge.follows.id)) {
      followers.push(edge);
      continue;
    }
    const ok = byId.has(edge.source) && byId.has(edge.target);
    const points = edge.paths?.length ? parsePath(edge.paths[0]) : [];
    // Every line is routed again, together, except where lines are to keep
    // their places: then only the lines that no longer fit.
    const reroute =
      ok &&
      (!partial ||
        moved.has(edge.source) ||
        moved.has(edge.target) ||
        points.length < 2 ||
        hits(points, boxes, new Set([edge.source, edge.target])) ||
        hits(points, names));
    plain.push({ edge, points, reroute });
  }
  const trees = groups.map((group) => {
    const members = group.memberIds.map((id) => {
      const edge = edgesById.get(id);
      const index = membership.get(id).find((m) => m.group === group).index;
      const d = edge?.branchPaths?.[index];
      return { id, edge, index, points: d ? parsePath(d) : [] };
    });
    const trunk = group.paths?.length ? parsePath(group.paths[0]) : [];
    const ok =
      byId.has(group.target) &&
      members.every((m) => m.edge && byId.has(m.edge.source));
    const reroute =
      ok &&
      (!partial ||
        moved.has(group.target) ||
        members.some((m) => moved.has(m.edge.source)) ||
        trunk.length < 2 ||
        hits(trunk, boxes, new Set([group.target])) ||
        members.some(
          (m) =>
            m.points.length < 2 ||
            hits(m.points, boxes, new Set([m.edge.source])),
        ));
    return { group, members, trunk, reroute };
  });

  // Ends on each side of each box: those of routes that stay are fixed, and
  // those of new routes spread round them.
  const sides = new Map();
  const addEnd = (box, side, item) => {
    const key = box.id + "\u0000" + side;
    if (!sides.has(key)) sides.set(key, { box, side, items: [] });
    sides.get(key).items.push(item);
  };
  const fixEnd = (id, p) => {
    const box = byId.get(id);
    if (!box || !p) return;
    const side = sideOf(box, p);
    if (side >= 0) addEnd(box, side, { pref: alongY(side) ? p.y : p.x });
  };
  for (const r of plain)
    if (!r.reroute && r.points.length) {
      fixEnd(r.edge.source, r.points[0]);
      fixEnd(r.edge.target, r.points[r.points.length - 1]);
    }
  for (const t of trees)
    if (!t.reroute) {
      fixEnd(t.group.target, t.trunk[t.trunk.length - 1]);
      for (const m of t.members) if (m.edge) fixEnd(m.edge.source, m.points[0]);
    }

  // Self loops sit on corners; their ends then count as fixed.
  const loopCount = new Map();
  for (const r of plain)
    if (r.reroute && r.edge.source === r.edge.target) {
      const box = byId.get(r.edge.source);
      const k = loopCount.get(box.id) || 0;
      loopCount.set(box.id, k + 1);
      const loop = selfLoop(box, k, boxes);
      r.route = loop.points;
      fixEnd(box.id, loop.points[0]);
      fixEnd(box.id, loop.points[loop.points.length - 1]);
    }

  // A generalization tree's trunk leaves its supertype on the side facing
  // its subtypes, from a junction the branches meet at.
  for (const t of trees)
    if (t.reroute) {
      const box = byId.get(t.group.target);
      const sources = t.members.map((m) => centreOf(byId.get(m.edge.source)));
      const centroid = {
        x: sources.reduce((s, c) => s + c.x, 0) / sources.length,
        y: sources.reduce((s, c) => s + c.y, 0) / sources.length,
      };
      const side = facing(box, pointBox(centroid));
      const [lo, hi] = sideRange(box, side);
      const middle = (lo + hi) / 2;
      // The trunk leans toward the subtypes, within the middle third of the
      // side, so the tree's branches stay short without leaving its centre.
      const along = round(
        clamp(
          alongY(side) ? centroid.y : centroid.x,
          middle - (hi - lo) / 6,
          middle + (hi - lo) / 6,
        ),
      );
      const port = portPoint(box, side, along);
      const junction = {
        x: round(port.x + DX[side] * JUNCTION),
        y: round(port.y + DY[side] * JUNCTION),
      };
      // Subtypes that stand together beyond that side meet just past
      // themselves, and one trunk runs on to the supertype: the tree is
      // drawn joined, not as lines side by side all the way.
      const gather = gatherPoint(
        box,
        side,
        t.members.map((m) => byId.get(m.edge.source)),
        junction,
        nodes,
      );
      t.side = side;
      t.trunk = gather ? [gather, junction, port] : [junction, port];
      t.gathered = Boolean(gather);
      addEnd(box, side, { pref: along });
    }

  // Every box keeps a margin on each side, as wide as the room to the next
  // box allows, which lines cross straight: a line's end, with its arrowhead,
  // diamond or crow's foot, never sits on a bend.
  const index = new Map(boxes.map((b, i) => [b.id, i]));
  const pads = boxes.map((b) =>
    [0, 1, 2, 3].map((side) => padOf(b, side, boxes)),
  );
  const shapes = boxes.map((b, i) => {
    const [e, s, w, n] = pads[i];
    return {
      x: b.x - w,
      y: b.y - n,
      width: b.width + w + e,
      height: b.height + n + s,
      // The box itself, which a line passing within its margin keeps clear.
      body: b,
    };
  });
  // A package's name, which no line runs through (after the boxes, whose
  // places count by their index).
  shapes.push(...names);

  // The places an end may leave its box from, among which the router
  // chooses, one line to a place: a foreign key's at its column's row, or a
  // little either way, on the left or the right; any other end's along every
  // side, a slot apart. Places the ends of lines that stay hold are left out.
  const offers = new Map();
  // Any other end leaves from the two sides that face the other end: the one
  // across the wider gap, then the one on the other axis; both of those
  // when the other end lies nearly in line, so a line can leave both boxes
  // on one side and run round what stands between them.
  const facingSides = (box, other) => {
    const primary = facing(box, other);
    const c = centreOf(box),
      o = centreOf(other);
    const [off, half] = alongY(primary)
      ? [o.y - c.y, Math.min(box.height, other.height) / 2]
      : [o.x - c.x, Math.min(box.width, other.width) / 2];
    const ahead = alongY(primary) ? (off >= 0 ? 1 : 3) : off >= 0 ? 0 : 2;
    return Math.abs(off) < half
      ? [primary, ahead, (ahead + 2) % 4]
      : [primary, ahead];
  };
  // A row's end leaves from the side facing the other box when that box
  // lies wholly to one side and nothing stands between them, rather than
  // looping round its own box from the far side; from either side
  // otherwise. A row several lines share leaves from every side one of them
  // wants.
  const rowSides = (box, other, y) => {
    const right = other.x >= box.x + box.width;
    if (!right && other.x + other.width > box.x) return [0, 2];
    const to = clamp(y, other.y, other.y + other.height);
    const band = {
      x: right ? box.x + box.width : other.x + other.width,
      y: Math.min(y, to),
      width: right
        ? other.x - box.x - box.width
        : box.x - other.x - other.width,
      height: Math.abs(to - y),
    };
    const blocked = boxes.some(
      (b) => b !== box && b !== other && overlapping(b, band, BUFFER),
    );
    return blocked ? [0, 2] : right ? [0] : [2];
  };
  const offer = (box, memberId, other, id) => {
    const row = memberId ? rowOffset(box, memberId) : null;
    const turned =
      row === null
        ? facingSides(box, other)
        : rowSides(box, other, box.y + row);
    const key = box.id + "\u0000" + (row === null ? "\u0001" + id : memberId);
    if (!offers.has(key))
      offers.set(key, {
        box,
        key,
        row,
        other,
        sides: turned,
        count: 0,
        lines: [],
      });
    const o = offers.get(key);
    if (row !== null)
      o.sides = [0, 2].filter((s) => o.sides.includes(s) || turned.includes(s));
    o.count += 1;
    o.lines.push({ id, other });
    return o;
  };
  // Places already offered on each side, by every end there: one end's
  // places keep an end gap from another's, so no two lines leave together.
  const offered = new Map();
  // A place whose line would leave into a package's name is no place.
  const named = (box, side, along) => {
    const from = portPoint(box, side, along);
    const to = {
      x: from.x + DX[side] * (PAD + BUFFER),
      y: from.y + DY[side] * (PAD + BUFFER),
    };
    return names.some((r) => rectTouchesSegment(r, from, to, 2));
  };
  // The tops a bottom faces across a short gap, and the other way round
  // (left and right sides keep to their rows): a line leaving one where a
  // line leaves the other would run on it.
  const across = new Map();
  const faces = (a, side, b) => {
    const key = a.id + "\u0000" + side;
    if (!across.has(key)) across.set(key, []);
    across.get(key).push(b.id + "\u0000" + ((side + 2) % 4));
  };
  for (const a of boxes)
    for (const b of boxes) {
      const below = b.y - a.y - a.height;
      if (
        below >= 0 &&
        below < ACROSS &&
        b.x < a.x + a.width &&
        a.x < b.x + b.width
      ) {
        faces(a, 1, b);
        faces(b, 3, a);
      }
    }
  const placesOn = (key) => [
    ...(sides.get(key)?.items.map((item) => item.pref) || []),
    ...(offered.get(key) || []),
  ];
  // A row's own middle, which it offers before its places, is not near it;
  // nor, for a line meant to run straight across, the place it runs to.
  const near = (box, side, along, own = null, straight = false) =>
    named(box, side, along) ||
    [
      ...placesOn(box.id + "\u0000" + side),
      ...(straight
        ? []
        : (across.get(box.id + "\u0000" + side) || []).flatMap(placesOn)),
    ].some((at) => at !== own && Math.abs(at - along) < END_GAP - 0.01);
  const placesOf = (o) => {
    const { box } = o;
    const places = [];
    // A row's own place is always offered.
    const add = (side, along, own = false, row = null) => {
      const [lo, hi] = sideSpan(box, side);
      along = round(own ? clamp(along, lo, hi) : along);
      // Rounding can carry a row's own place a hair past its side's end.
      if (
        along < lo - 0.01 ||
        along > hi + 0.01 ||
        (!own && near(box, side, along, row))
      )
        return false;
      if (places.some((p) => p.side === side && p.along === along))
        return false;
      places.push({ side, along });
      return true;
    };
    if (o.row !== null) {
      const at = round(box.y + o.row);
      if (o.count > 2) {
        // A key many lines reach takes them on both sides, so they need not
        // cross one another to fan out along one, and within its own row:
        // a line that met another column's row would read as that column's
        // key. Past the row's places, lines meet at them (see routeAll).
        o.sides = [0, 2];
        for (const side of o.sides)
          for (const k of IN_ROW) add(side, at + k, true);
      } else
        for (const side of o.sides)
          if (o.count === 1) add(side, at, true);
          else
            for (const k of IN_ROW.slice(1))
              // Two lines keep an end gap from the next row's, or crowd
              // their own row's middle.
              if (!add(side, at + k, false, at)) add(side, at + k / 2, true);
    } else for (const [side, along] of o.slots) add(side, along, true);
    for (const p of places) {
      const key = box.id + "\u0000" + p.side;
      if (!offered.has(key)) offered.set(key, []);
      offered.get(key).push(p.along);
    }
    const i = index.get(box.id);
    return places.map((p) => {
      const port = portPoint(box, p.side, p.along);
      const pad = pads[i][p.side];
      return {
        ...p,
        port,
        x: round(port.x + DX[p.side] * pad),
        y: round(port.y + DY[p.side] * pad),
      };
    });
  };
  for (const r of plain)
    if (r.reroute && !r.route)
      r.ends = [
        offer(
          byId.get(r.edge.source),
          r.edge.sourceMember,
          byId.get(r.edge.target),
          r.edge.id + "\u0000source",
        ),
        offer(
          byId.get(r.edge.target),
          r.edge.targetMember,
          byId.get(r.edge.source),
          r.edge.id + "\u0000target",
        ),
      ];
  for (const t of trees)
    if (t.reroute)
      for (const m of t.members)
        m.end = offer(
          byId.get(m.edge.source),
          null,
          pointBox(t.trunk[0]),
          m.id + "\u0000" + t.group.id,
        );
  // Rows first: their places are few and fixed; then each row's own place
  // before the others' further ones.
  const ordered = [...offers.values()].sort(
    (a, b) => (a.row === null) - (b.row === null),
  );
  for (const o of ordered)
    if (o.row !== null) {
      for (const side of [0, 2]) {
        const key = o.box.id + "\u0000" + side;
        if (!offered.has(key)) offered.set(key, []);
        offered.get(key).push(round(o.box.y + o.row));
      }
    }
  // Nothing stands between two places on facing sides.
  const between = (a, b) =>
    boxes.some(
      (box) =>
        box !== a.box &&
        box !== b.box &&
        crosses(
          portPoint(a.box, a.side, a.along),
          portPoint(b.box, b.side, b.along),
          box,
          -BUFFER,
        ),
    );
  const reserve = (o, side, along) => {
    o.aligned = [side, along];
    const key = o.box.id + "\u0000" + side;
    if (!offered.has(key)) offered.set(key, []);
    offered.get(key).push(along);
  };
  // A line from a key's row, alone there and leaving from one side, to a
  // box whose facing side reaches the row's height, gets a place there:
  // it runs straight across.
  for (const r of plain) {
    const [a, b] = r.ends || [];
    if (!a || !b || (a.row === null) === (b.row === null)) continue;
    const [row, end] = a.row !== null ? [a, b] : [b, a];
    if (row.count !== 1 || row.sides.length !== 1) continue;
    const side = (row.sides[0] + 2) % 4;
    if (end.sides[0] !== side) continue;
    const y = round(row.box.y + row.row);
    const [lo, hi] = sideSpan(end.box, side);
    if (y < lo || y > hi || near(end.box, side, y, null, true)) continue;
    if (
      between(
        { box: row.box, side: row.sides[0], along: y },
        { box: end.box, side, along: y },
      )
    )
      continue;
    reserve(end, side, y);
  }
  // Two boxes that face each other across a gap, level enough to share a
  // height (or a column), get a place at that height on both: the line
  // between them can run straight across.
  for (const r of plain) {
    const [a, b] = r.ends || [];
    if (!a || !b || a.row !== null || b.row !== null) continue;
    const side = a.sides[0];
    if (b.sides[0] !== (side + 2) % 4) continue;
    const [alo, ahi] = sideSpan(a.box, side),
      [blo, bhi] = sideSpan(b.box, b.sides[0]);
    const lo = Math.max(alo, blo),
      hi = Math.min(ahi, bhi);
    if (hi < lo) continue;
    const middle = (lo + hi) / 2;
    for (let k = 0; middle - k * END_GAP >= lo - 0.01; k++) {
      const at = [middle - k * END_GAP, middle + k * END_GAP].find(
        (v) =>
          v <= hi + 0.01 &&
          !near(a.box, side, v, null, true) &&
          !near(b.box, b.sides[0], v, null, true) &&
          !between(
            { box: a.box, side, along: v },
            { box: b.box, side: b.sides[0], along: v },
          ),
      );
      if (at === undefined) continue;
      reserve(a, side, round(at));
      reserve(b, b.sides[0], round(at));
      break;
    }
  }
  // The other ends on a side share its slots, in the order of where their
  // other ends lie along it, so lines leaving one side do not cross there:
  // slots a slot apart, or closer where the side is short, clear of the
  // rows' places and of the ends that stay.
  const wanting = new Map();
  for (const o of ordered) {
    if (o.row !== null) continue;
    o.slots = [];
    for (const side of o.sides) {
      const key = o.box.id + "\u0000" + side;
      if (!wanting.has(key)) wanting.set(key, { box: o.box, side, ends: [] });
      wanting.get(key).ends.push(o);
    }
  }
  for (const { box, side, ends } of wanting.values()) {
    const [lo, hi] = sideSpan(box, side);
    const middle = (lo + hi) / 2;
    const facingIt = ends.filter((o) => o.sides[0] === side);
    // Slots from the middle out, or either side of it, whichever fits more.
    const grid = (step, from) => {
      const out = [];
      for (let k = 0; from - k * step >= lo - 0.01; k++)
        for (const at of from === middle && !k
          ? [from]
          : [from - k * step, middle + (middle - from) + k * step])
          if (at >= lo - 0.01 && at <= hi + 0.01 && !near(box, side, at))
            out.push(round(at));
      return out;
    };
    // Never closer than an end gap: the ends a side has no slot for take
    // another side's (below).
    let slots = [];
    for (const step of [SLOT, END_GAP]) {
      const centred = grid(step, middle),
        offset = grid(step, middle - step / 2);
      slots = offset.length > centred.length ? offset : centred;
      if (slots.length >= ends.length) break;
    }
    slots.sort((a, b) => a - b);
    const wants = (o) => {
      const c = centreOf(o.other);
      return alongY(side) ? c.y : c.x;
    };
    // Short of slots for all, the ends that face the side take them.
    const sharing = slots.length >= ends.length ? ends : facingIt;
    if (!sharing.length) continue;
    const inOrder = [...sharing].sort((a, b) => wants(a) - wants(b));
    // Each end takes the slots of its share of the side, in order.
    slots.forEach((at, k) => {
      const o = inOrder[Math.floor((k * inOrder.length) / slots.length)];
      o.slots.push([side, at]);
    });
    // Seen by the sides facing this one across a gap.
    const key = box.id + "\u0000" + side;
    if (!offered.has(key)) offered.set(key, []);
    offered.get(key).push(...slots);
  }
  // An end its sides have no room for (a short box, many lines) takes the
  // free place nearest the middle of another side, rather than crowding in;
  // with none left anywhere, the middle of the side it faces.
  // Any end's slot, the fallbacks given before this one's included.
  const taken = (box, side, at) =>
    ordered.some(
      (o) =>
        o.box === box &&
        o.slots?.some(([s, a]) => s === side && Math.abs(a - at) < END_GAP - 1),
    );
  for (const o of ordered) if (o.aligned) o.slots.unshift(o.aligned);
  for (const o of ordered) {
    if (o.row !== null || o.slots.length) continue;
    // Its own sides first, where another end left room, then the others.
    const order = [
      ...o.sides,
      ...[0, 1, 2, 3].filter((s) => !o.sides.includes(s)),
    ];
    for (const side of order) {
      // Another side only when its own have no room.
      if (o.slots.length && !o.sides.includes(side)) break;
      const [lo, hi] = sideSpan(o.box, side);
      const middle = (lo + hi) / 2;
      for (let k = 0; middle - k * END_GAP >= lo - 0.01; k++) {
        const at = [middle - k * END_GAP, middle + k * END_GAP].find(
          (a) => !near(o.box, side, a) && !taken(o.box, side, a),
        );
        if (at === undefined) continue;
        o.slots.push([side, round(at)]);
        break;
      }
    }
    if (!o.slots.length) {
      const [lo, hi] = sideSpan(o.box, o.sides[0]);
      o.slots.push([o.sides[0], round((lo + hi) / 2)]);
    }
  }
  for (const o of ordered) o.places = placesOf(o);
  // The lines into one row take its places on each side in the order their
  // other ends lie, one each, so they do not cross one another leaving it;
  // where a side has too few for that, they share them all.
  for (const o of ordered) {
    if (o.row === null || o.count < 2) continue;
    const lines = [...o.lines].sort(
      (a, b) => centreOf(a.other).y - centreOf(b.other).y,
    );
    const bySide = [0, 2]
      .map((side) =>
        o.places
          .filter((p) => p.side === side)
          .sort((a, b) => a.along - b.along),
      )
      .filter((here) => here.length);
    if (bySide.some((here) => here.length < lines.length)) continue;
    o.share = new Map(
      lines.map((line, k) => [
        line.id,
        bySide.map(
          (here) =>
            here[Math.round((k * (here.length - 1)) / (lines.length - 1))],
        ),
      ]),
    );
  }
  const endOf = (o, id) =>
    o.share?.has(id)
      ? {
          box: index.get(o.box.id),
          key: o.key + "\u0000" + id,
          pins: o.share.get(id),
        }
      : { box: index.get(o.box.id), key: o.key, pins: o.places };
  // The port a route leaves from: the place whose pin it starts at.
  const portAt = (o, p) =>
    o.places.find((q) => Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) < 0.5)
      ?.port;
  // Without the router, or where it found no way, a plain elbow between the
  // places facing each other.
  const facingPlace = (o, other) => {
    const side =
      o.row === null
        ? facing(o.box, other)
        : centreOf(other).x >= centreOf(o.box).x
          ? 0
          : 2;
    return (
      o.places.find((p) => p.side === side) ||
      o.places[0] || {
        side,
        ...portPoint(
          o.box,
          side,
          alongY(side) ? centreOf(o.box).y : centreOf(o.box).x,
        ),
        port: portPoint(
          o.box,
          side,
          alongY(side) ? centreOf(o.box).y : centreOf(o.box).x,
        ),
      }
    );
  };
  const jobs = [];
  for (const r of plain)
    if (r.reroute && !r.route) {
      const [a, b] = r.ends;
      jobs.push({
        ends: [a.box, b.box],
        from: endOf(a, r.edge.id + "\u0000source"),
        to: endOf(b, r.edge.id + "\u0000target"),
        done: (points) => {
          const start = points && portAt(a, points[0]),
            end = points && portAt(b, points.at(-1));
          if (start && end) r.route = simplify([start, ...points, end]);
          else {
            const p = facingPlace(a, b.box),
              q = facingPlace(b, a.box);
            r.route = simplify([p.port, ...elbow(p, q), q.port]);
          }
        },
      });
    }
  const junctions = [];
  for (const t of trees)
    if (t.reroute) {
      const junction = junctions.push(t.trunk[0]) - 1;
      if (t.gathered) {
        const [gather, near, port] = t.trunk;
        const stub = junctions.push(near) - 1;
        jobs.push({
          ends: [pointBox(gather), pointBox(near)],
          from: { junction },
          to: { junction: stub },
          tree: t,
          done: (points) => {
            t.trunk = simplify([
              ...(points?.length >= 2
                ? points
                : elbow({ ...gather, side: t.side }, near)),
              port,
            ]);
          },
        });
      }
      for (const m of t.members) {
        const a = m.end;
        jobs.push({
          tree: t,
          ends: [a.box, pointBox(t.trunk[0])],
          from: endOf(a),
          to: { junction },
          done: (points) => {
            const start = points && portAt(a, points[0]);
            if (start) m.points = simplify([start, ...points]);
            else {
              const p = facingPlace(a, pointBox(t.trunk[0]));
              m.points = simplify([p.port, ...elbow(p, t.trunk[0])]);
            }
            if (t.gathered) m.points = ontoBus(m.points, t, nodes);
          },
        });
      }
    }
  // A package's border is a wall, with a door where its own lines cross
  // it: a line between packages runs through the gaps between them, never
  // through a third.
  const obstacles = [...shapes, ...packageWalls(packages, names, jobs)];
  const routes = routeAll({ boxes: obstacles, connectors: jobs, junctions });
  // The lines that stay, and the packages' outlines, which are tracks too:
  // no line runs along a border.
  const kept = [
    ...plain.filter((r) => !r.reroute).map((r) => r.points),
    ...trees
      .filter((t) => !t.reroute)
      .flatMap((t) => [t.trunk, ...t.members.map((m) => m.points)]),
  ].flatMap(segmentsOf);
  for (const p of packages)
    for (const s of segmentsOf([
      { x: p.x, y: p.y },
      { x: p.x + p.width, y: p.y },
      { x: p.x + p.width, y: p.y + p.height },
      { x: p.x, y: p.y + p.height },
      { x: p.x, y: p.y },
    ]))
      kept.push(Object.assign(s, { outline: true }));
  // A line sent far round to cross fewer lines takes the short way, as the
  // router finds it with crossings free, where that crosses few more: a
  // hop or two reads better than a line round the whole diagram.
  if (routes) {
    const lengthOf = (p) => {
      let n = 0;
      for (let i = 1; i < p.length; i++)
        n += Math.abs(p[i].x - p[i - 1].x) + Math.abs(p[i].y - p[i - 1].y);
      return n;
    };
    const far = (p) =>
      p &&
      lengthOf(p) >
        DETOUR.ratio *
          (Math.abs(p.at(-1).x - p[0].x) + Math.abs(p.at(-1).y - p[0].y)) +
          DETOUR.length;
    if (routes.some(far)) {
      const short = routeAll({
        boxes: shapes,
        connectors: jobs,
        junctions,
        quick: true,
      });
      const segments = routes.map((p) => (p ? segmentsOf(p) : []));
      const same = (a, b) =>
        Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
      routes.forEach((p, k) => {
        const q = short?.[k];
        if (!far(p) || !q || lengthOf(q) > DETOUR.shorter * lengthOf(p)) return;
        const others = segments
          .filter((_, j) => j !== k)
          .flat()
          .concat(kept);
        // It ends where no other line does, and runs along none.
        if (
          routes.some(
            (r, j) =>
              j !== k &&
              r &&
              [r[0], r.at(-1)].some((e) => same(e, q[0]) || same(e, q.at(-1))),
          ) ||
          segmentsOf(q).some(([a, b]) => alongOf(a, b, others))
        )
          return;
        if (crossingsOf(q, others) > crossingsOf(p, others) + DETOUR.crossings)
          return;
        routes[k] = q;
        segments[k] = segmentsOf(q);
      });
    }
  }
  // A line the router found no way for among the packages' walls (a door
  // too narrow for it), a tree's branch too, is routed on its own round the
  // boxes alone, rather
  // than drawn as a plain elbow through whatever stands in its way; the
  // pass below then keeps it out of other packages where it can.
  if (routes)
    jobs.forEach((job, k) => {
      if (routes[k]) return;
      routes[k] =
        routeAll({ boxes: shapes, connectors: [job], junctions })?.[0] ?? null;
    });
  // A line that strayed out of its package and back, or through another
  // package, by a door kept for other lines, is routed again.
  if (routes) keepToPackages(routes, jobs, packages, shapes);
  // A line that wrapped round its own box to leave from the far side
  // leaves from the near one, where that is barely longer.
  if (routes) nearerEnds(routes, jobs, obstacles);
  if (routes) {
    const segments = routes.map((points) => (points ? segmentsOf(points) : []));
    // What a moved run may not pass: the boxes and the packages' names.
    const solid = [...boxes, ...names];
    // A tree's own lines meet and run together: they are not each other's
    // others.
    const othersOf = (k) =>
      segments
        .filter(
          (_, j) => j !== k && !(jobs[k].tree && jobs[j].tree === jobs[k].tree),
        )
        .flat()
        .concat(kept);
    routes.forEach((points, k) => {
      if (!points) return;
      routes[k] = straighten(points, solid, othersOf(k));
      segments[k] = segmentsOf(routes[k]);
    });
    routes.forEach((points, k) => {
      if (!points) return;
      const others = othersOf(k);
      // Straightened again: a run moved aside may leave a small step.
      routes[k] = straighten(separate(points, solid, others), solid, others);
      segments[k] = segmentsOf(routes[k]);
    });
  }
  jobs.forEach((job, k) => job.done(routes?.[k] ?? null));
  const drawn = [
    ...plain.map((r) => ({ points: r.route || r.points })),
    ...trees.flatMap((t) => [
      { points: t.trunk },
      ...t.members.map((m) => ({ points: m.points })),
    ]),
  ];

  // Labels: those of new routes, and any a moved box (or a changed one's
  // tag, above its corner) now covers.
  const tags = boxes
    .map((b) => {
      const tag = changeTag(b);
      return tag && { ...tag, x: b.x + tag.x, y: b.y + tag.y };
    })
    .filter(Boolean);
  const covered = (l) =>
    boxes.some((b) => overlapping(l, b, 0)) ||
    tags.some((t) => overlapping(l, t, 0));
  const tasks = [];
  const fixedLabels = [];
  const newLabels = new Map();
  const relabel = (owner, labels, routes, nameRoutes) => {
    const copies = labels.map((l) => ({ ...l, ...fitted(l) }));
    newLabels.set(owner, copies);
    tasks.push({ labels: copies, routes, nameRoutes });
  };
  for (const r of plain) {
    const labels = r.edge.labels || [];
    if (!labels.length) continue;
    const route = r.route || r.points;
    if (r.route || (route.length >= 2 && labels.some(covered)))
      relabel(r.edge, labels, [route], [route]);
    else fixedLabels.push(...labels);
  }
  for (const t of trees) {
    const labels = t.group.labels || [];
    if (!labels.length) continue;
    const routes = [t.trunk, ...t.members.map((m) => m.points)];
    if (t.reroute || (t.trunk.length >= 2 && labels.some(covered)))
      relabel(t.group, labels, [t.trunk], routes);
    else fixedLabels.push(...labels);
  }
  const allSegments = drawn.flatMap((d) => segmentsOf(d.points));
  placeLabels(tasks, boxes, [...fixedLabels, ...tags], allSegments);

  // The new scene.
  const changed = new Map();
  for (const r of plain)
    if (r.route || newLabels.has(r.edge))
      changed.set(r.edge.id, {
        ...r.edge,
        ...(r.route ? { paths: [pathOf(r.route)] } : {}),
        labels: newLabels.get(r.edge) || r.edge.labels,
      });
  const plainById = new Map(plain.map((r) => [r.edge.id, r]));
  for (const edge of followers) {
    const led = plainById.get(edge.follows.id);
    const route = led && (led.route || led.points);
    if (!route?.length) continue;
    changed.set(edge.id, {
      ...edge,
      paths: [pathOf(edge.follows.reversed ? [...route].reverse() : route)],
    });
  }
  const newGroups = trees.map((t) => {
    if (!t.reroute && !newLabels.has(t.group)) return t.group;
    if (t.reroute)
      for (const m of t.members) {
        const edge = changed.get(m.id) || m.edge;
        const paths = [...edge.paths];
        const branchPaths = [...(edge.branchPaths || [])];
        paths[m.index] = pathOf([...m.points, ...t.trunk.slice(1)]);
        branchPaths[m.index] = pathOf(m.points);
        changed.set(m.id, { ...edge, paths, branchPaths });
      }
    return {
      ...t.group,
      ...(t.reroute ? { paths: [pathOf(t.trunk)] } : {}),
      labels: newLabels.get(t.group) || t.group.labels,
    };
  });
  let edges = scene.edges.map((e) => changed.get(e.id) || e);
  let outGroups = newGroups;
  let outNodes = nodes;
  // Size, and the shift that keeps everything inside the padding.
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const take = (x, y, w = 0, h = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  };
  for (const n of nodes) take(n.x, n.y, n.width, n.height);
  for (const p of packages) take(p.x, p.y, p.width, p.height);
  for (const item of [...edges, ...outGroups]) {
    for (const d of item.paths || [])
      for (const p of parsePath(d)) take(p.x, p.y);
    for (const l of item.labels || []) take(l.x, l.y, l.width, l.height);
  }
  if (x0 === Infinity) x0 = y0 = x1 = y1 = PADDING;
  const dx = x0 < PADDING ? round(PADDING - x0) : 0;
  const dy = y0 < PADDING ? round(PADDING - y0) : 0;
  if (dx || dy) {
    const movePath = (d) =>
      pathOf(parsePath(d).map((p) => ({ x: p.x + dx, y: p.y + dy })));
    const moveLabel = (l) => ({ ...l, x: round(l.x + dx), y: round(l.y + dy) });
    const moveItem = (item) => ({
      ...item,
      ...(item.paths ? { paths: item.paths.map(movePath) } : {}),
      ...(item.branchPaths
        ? { branchPaths: item.branchPaths.map(movePath) }
        : {}),
      ...(item.labels ? { labels: item.labels.map(moveLabel) } : {}),
    });
    outNodes = nodes.map((n) => ({
      ...n,
      x: round(n.x + dx),
      y: round(n.y + dy),
    }));
    edges = edges.map(moveItem);
    outGroups = outGroups.map(moveItem);
    packages = packages.map((p) => ({
      ...p,
      x: round(p.x + dx),
      y: round(p.y + dy),
    }));
  }
  return {
    ...scene,
    nodes: outNodes,
    edges,
    ...(scene.generalizationGroups ? { generalizationGroups: outGroups } : {}),
    ...(scene.packages ? { packages } : {}),
    width: round(x1 + dx + PADDING),
    height: round(y1 + dy + PADDING),
    offset: { x: dx, y: dy },
  };
}
