// Routes relations as orthogonal lines round the boxes, with libavoid
// (Wybrow, Marriott and Stuckey's connector router, as in Inkscape and
// Dunnart; LGPL-2.1, compiled to WebAssembly by libavoid-js). It finds each
// line on a visibility graph of the boxes' corners with A*, counting length,
// bends and crossings, then nudges lines that would share a track apart.
//
// The WebAssembly loads once, asynchronously: call loadRouter() before the
// first routeAll(), which routes nothing (and returns null) until it has.

// Each bend costs as much as this many pixels of length, so a line takes the
// fewest turns the boxes allow.
const SEGMENT = 100;
// What crossing another line costs, and running along one. Weighing them
// makes the search grow steeply with the number of lines (crossings at 150
// lines take seconds), so crossings count up to CROSSINGS lines, and shared
// tracks up to SHARED_TRACKS.
const CROSSING = 400;
const SHARED = 100;
const CROSSINGS = 40;
const SHARED_TRACKS = 150;
// Clearance from the boxes, and the distance between nudged lines.
export const BUFFER = 8;
const SPACING = 20;

let avoid = null;
let loading = null;
let library = null;
let warned = false;

/**
 * Loads the router, once. `wasm` is where libavoid.wasm is served, when it is
 * not beside libavoid-js's own module.
 */
export function loadRouter(wasm) {
  if (avoid) return Promise.resolve(avoid);
  loading ??= import("libavoid-js")
    .then(async ({ AvoidLib }) => {
      await AvoidLib.load(wasm);
      library = AvoidLib;
      avoid = AvoidLib.getInstance();
      return avoid;
    })
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}

export const routerReady = () => avoid !== null;

// Sides, numbered as arrange.mjs numbers them: right, bottom, left, top.
const directions = (A) => [
  A.ConnDirFlag.ConnDirRight,
  A.ConnDirFlag.ConnDirDown,
  A.ConnDirFlag.ConnDirLeft,
  A.ConnDirFlag.ConnDirUp,
];

/**
 * Routes `connectors` round `boxes` ({ x, y, width, height }). A connector's
 * ends are { box, key, pins }: the places on boxes[box] it may leave from,
 * each { side, x, y } on that side, which a line leaves straight out of. Ends
 * with one key share their places, one line to a place, and the router
 * chooses each line's place. An end may instead be { junction }, an index into
 * `junctions` ({ x, y }), where lines meet. With `quick`, the router skips the
 * costs of crossings and shared tracks, to find each line's shortest way.
 * Returns
 * each connector's points, null for one it could not route round the boxes,
 * or null in all if the router has not loaded or fails.
 */
export function routeAll({ boxes, connectors, junctions = [], quick = false }) {
  if (!avoid || !connectors.length) return avoid ? [] : null;
  const A = avoid;
  let router = null;
  try {
    router = new A.Router(A.RouterFlag.OrthogonalRouting);
    const P = A.RoutingParameter,
      O = A.RoutingOption;
    const lines = connectors.length;
    const crossings = !quick && lines <= CROSSINGS;
    const shared = !quick && lines <= SHARED_TRACKS;
    router.setRoutingParameter(P.segmentPenalty, SEGMENT);
    router.setRoutingParameter(P.crossingPenalty, crossings ? CROSSING : 0);
    router.setRoutingParameter(P.fixedSharedPathPenalty, shared ? SHARED : 0);
    router.setRoutingParameter(P.shapeBufferDistance, BUFFER);
    router.setRoutingParameter(P.idealNudgingDistance, SPACING);
    // A line's end stays at the place chosen for it (a foreign key at its
    // column's row): only the segments between its ends are nudged apart.
    router.setRoutingOption(O.nudgeOrthogonalSegmentsConnectedToShapes, false);
    router.setRoutingOption(O.nudgeOrthogonalTouchingColinearSegments, true);
    // Lines that meet at a junction (a generalization tree's branches) run
    // together into it, joined, rather than side by side.
    router.setRoutingOption(O.nudgeSharedPathsWithCommonEndPoint, false);
    // Unifying segments first straightens a few lines more, at many times
    // the cost on a large scene.
    router.setRoutingOption(O.performUnifyingNudgingPreprocessingStep, false);
    const shapes = boxes.map((b) =>
      router.addShape({ x: b.x, y: b.y, width: b.width, height: b.height }),
    );
    const joints = junctions.map((p) => {
      const junction = router.addJunction({ x: p.x, y: p.y });
      junction.setPositionFixed(true);
      return junction;
    });
    const dir = directions(A);
    const classes = new Map();
    // A pin with directions takes one line. Ends with one key share their
    // places while there are as many as lines; past that (a key many tables
    // refer to), each line takes a class of its own over the same places, so
    // lines meet there rather than find no end. (libavoid's pins that take
    // several lines corrupt its memory on such rows.)
    const uses = new Map();
    for (const c of connectors)
      for (const end of [c.from, c.to])
        if (end.junction === undefined)
          uses.set(end.key, (uses.get(end.key) || 0) + 1);
    const endOf = (end, k) => {
      if (end.junction !== undefined) return { junction: joints[end.junction] };
      const key =
        uses.get(end.key) > end.pins.length ? `${end.key}\u0000${k}` : end.key;
      let pin = classes.get(key);
      if (!pin) {
        pin = classes.size + 1;
        classes.set(key, pin);
        const b = boxes[end.box];
        // libavoid refuses a pin even a rounding past its box's edge, and
        // then the line has no end there: the pin stays on the box.
        const within = (v, size) => Math.min(Math.max(v, 0), size - 0.01);
        for (const place of end.pins)
          shapes[end.box].addPin({
            classId: pin,
            x: within(place.x - b.x, b.width),
            y: within(place.y - b.y, b.height),
            proportional: false,
            directions: dir[place.side],
          });
      }
      return { shape: shapes[end.box], pin };
    };
    const routed = connectors.map((c, k) =>
      router.addConnector(endOf(c.from, k), endOf(c.to, k)),
    );
    router.processTransaction();
    // A line the router found no way for runs straight from centre to
    // centre, square or not: a route counts only when it starts and ends at
    // one of its ends' places.
    const at = (end, p) =>
      end.junction !== undefined
        ? Math.hypot(
            p.x - junctions[end.junction].x,
            p.y - junctions[end.junction].y,
          ) < 1
        : end.pins.some((place) => {
            const b = boxes[end.box];
            const x = Math.min(Math.max(place.x, b.x), b.x + b.width),
              y = Math.min(Math.max(place.y, b.y), b.y + b.height);
            return Math.hypot(p.x - x, p.y - y) < 1;
          });
    // A segment through a box that is not one of its line's ends hides the
    // line under it: such a route counts as not found. A shape with a `body`
    // (a box with its margin) counts only that box: a line may pass within
    // the margin.
    const inside = ({ body, ...shape }, p, q) => {
      const b = body ?? shape;
      return (
        Math.max(p.x, q.x) > b.x + 1 &&
        Math.min(p.x, q.x) < b.x + b.width - 1 &&
        Math.max(p.y, q.y) > b.y + 1 &&
        Math.min(p.y, q.y) < b.y + b.height - 1
      );
    };
    const clear = (c, points) =>
      points.every(
        (p, i) =>
          i === 0 ||
          boxes.every(
            (b, n) =>
              n === c.from.box ||
              n === c.to.box ||
              !inside(b, points[i - 1], p),
          ),
      );
    return routed.map((line, k) => {
      const points = line.displayRoute().map((p) => ({ x: p.x, y: p.y }));
      const upright = points.every(
        (p, i) =>
          i === 0 ||
          Math.abs(p.x - points[i - 1].x) < 0.01 ||
          Math.abs(p.y - points[i - 1].y) < 0.01,
      );
      return upright &&
        points.length >= 2 &&
        at(connectors[k].from, points[0]) &&
        at(connectors[k].to, points.at(-1)) &&
        clear(connectors[k], points)
        ? points
        : null;
    });
  } catch (error) {
    // A WebAssembly module that aborted routes nothing again: the next
    // loadRouter() loads a fresh one, so one scene cannot break routing for
    // the rest of the process.
    const aborted =
      error instanceof WebAssembly.RuntimeError ||
      /abort/i.test(error?.message);
    if (!warned || aborted)
      console.warn("Coord: the diagram router failed", error);
    warned = true;
    if (aborted) {
      if (library) library.avoidLib = undefined;
      avoid = null;
      loading = null;
      router = null;
    }
    return null;
  } finally {
    try {
      router?.delete();
    } catch {
      // Gone with the module.
    }
  }
}
