const WHEEL_ZOOM_SENSITIVITY = 0.0015;
const PINCH_GESTURE_SENSITIVITY = 0.15;
const PAN_EASING_MS = 50;
const DRAG_EASING_MS = 28;
const ZOOM_EASING_MS = 90;
const clampScale = (scale) => Math.max(0.08, Math.min(3.5, scale));
// Small diagrams may be enlarged to fill the canvas, but not beyond this zoom.
const MAX_FIT_SCALE = 1.5;
const FIT_PADDING = 24;
// The scales at which a diagram reads on opening: the whole, fitted, from
// WHOLE_READABLE up (it opens so); otherwise its focus, closer, from
// FOCUS_READABLE up; below that, the whole as fitted, since a view cut at a
// larger, still unreadable scale shows neither the whole nor a part.
const WHOLE_READABLE = 0.6;
const FOCUS_READABLE = 0.5;
// Below this zoom member rows are too small to read, and boxes show their
// names alone (the level "mid"); below LABELS_SCALE the names of lines and
// the change tags go too (the level "far").
const FAR_SCALE = 0.6;
const LABELS_SCALE = 0.4;
// A line's name: its size in the world, and the least it shows at on
// screen.
const LABEL_SIZE = 13;
const LABEL_PX = 9.5;
// The most a label grows by: labelRoom.mjs's LABEL_BOOST (this file loads
// on its own, without imports).
const LABEL_BOOST = 1.7;
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
// How far the grid layer extends past the canvas on each side (its stylesheet
// inset), and how many raster sizes it has per doubling of the zoom.
const GRID_OVERHANG = 64;
const GRID_LEVELS = 8;

// The SVG camera updates outside React's render cycle. Only its rounded zoom
// readout becomes React state; every animation frame can stay inexpensive.
// `insets` reports canvas edges covered by floating UI (toolbars, inspector).
// Fit and reveal keep the diagram inside the remaining visible area.
export function createCamera({
  canvasRef,
  worldRef,
  onZoom,
  onTap,
  onMotion,
  insets = () => NO_INSETS,
}) {
  let camera = { x: 0, y: 0, scale: 1, fitted: true };
  let destination = { ...camera };
  let activeKey = null;
  let motionFrame = null;
  let motionTime = 0;
  let easing = PAN_EASING_MS;
  let reducedMotion = false;
  let grid = null;
  let gridLevel = null;
  let zoomReadout = null;
  let drag = null;
  let moved = false;
  let initialFocus = [];
  const cameras = new Map();
  const pointers = new Map();

  function cancelMotion() {
    if (motionFrame !== null) cancelAnimationFrame(motionFrame);
    motionFrame = null;
    destination = { ...camera };
  }

  // The world is promoted to a layer of its own only while it moves: a layer
  // the compositor scales keeps the raster of the zoom it was drawn at, so
  // once the camera settles it is drawn again, sharp at its new scale.
  let lod = null,
    labelBoost = 1;
  function paint(moving = false) {
    const world = worldRef.current;
    world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
    if (moving) world.classList.add("moving");
    else world.classList.remove("moving");
    // How much a box shows: farther away, its name alone; farthest, without
    // the names of its lines.
    const level =
      camera.scale < LABELS_SCALE
        ? "far"
        : camera.scale < FAR_SCALE
          ? "mid"
          : "near";
    if (level !== lod) {
      lod = level;
      if (world.dataset) world.dataset.lod = level;
    }
    // Until far, where they hide, a line's labels grow against the zoom so
    // they stay about LABEL_PX on screen, as far as each one's room allows
    // (labelRoom.mjs); in steps, so a zoom does not restyle the labels
    // every frame.
    const boost =
      level !== "far"
        ? Math.round(
            Math.max(
              1,
              Math.min(LABEL_BOOST, LABEL_PX / (LABEL_SIZE * camera.scale)),
            ) * 20,
          ) / 20
        : 1;
    if (boost !== labelBoost) {
      labelBoost = boost;
      world.style.setProperty?.("--label-boost", String(boost));
    }
    if (grid) {
      // The dot pattern is rasterized at a zoom rounded down to one of eight
      // levels per doubling, and the grid layer is scaled the rest of the way
      // (by under 9%). Zooming within a level then only transforms the layer
      // instead of repainting its background every frame.
      const level =
        2 ** (Math.floor(Math.log2(camera.scale) * GRID_LEVELS) / GRID_LEVELS);
      // Thin out world-grid points at distant zoom levels. The retained points
      // stay anchored to world coordinates rather than sliding during a zoom.
      const step = 20 * 2 ** Math.ceil(Math.log2(16 / (20 * level)));
      const raster = step * level;
      const spacing = step * camera.scale;
      const phase = (n) => ((n % spacing) + spacing) % spacing;
      // Blend neighboring densities so crossing a zoom threshold does not
      // suddenly replace the dot pattern. Both layers share the same origin,
      // which is also the layer's transform origin.
      if (gridLevel !== level) {
        gridLevel = level;
        const fine = Math.max(0, Math.min(1, raster / 16 - 1));
        grid.style.backgroundImage = [fine, 1 - fine]
          .map(
            (opacity) =>
              `radial-gradient(color-mix(in srgb,var(--grid) ${opacity * 100}%,transparent) 0.7px,transparent 0.7px)`,
          )
          .join(",");
        grid.style.backgroundSize = `${raster / 2}px ${raster / 2}px,${raster}px ${raster}px`;
        grid.style.backgroundPosition = `${GRID_OVERHANG - raster / 4}px ${GRID_OVERHANG - raster / 4}px,${GRID_OVERHANG - raster / 2}px ${GRID_OVERHANG - raster / 2}px`;
      }
      grid.style.transform = `translate3d(${phase(camera.x)}px,${phase(camera.y)}px,0) scale(${camera.scale / level})`;
    }
    const value = Math.round(camera.scale * 100);
    if (value !== zoomReadout) {
      zoomReadout = value;
      onZoom(value);
    }
  }

  function snapTo(next) {
    cancelMotion();
    camera = { ...next };
    destination = { ...next };
    paint();
  }

  function animateMotion(time) {
    const elapsed = Math.max(0, Math.min(time - motionTime, 64));
    motionTime = time;
    const scaleGap = Math.log(destination.scale / camera.scale);
    const dx = destination.x - camera.x;
    const dy = destination.y - camera.y;
    if (
      Math.max(Math.abs(dx), Math.abs(dy)) < 0.05 &&
      Math.abs(scaleGap) < 0.0001
    ) {
      motionFrame = null;
      camera = { ...destination };
      paint();
      return;
    }
    const amount = 1 - Math.exp(-elapsed / easing);
    const scale = camera.scale * Math.exp(scaleGap * amount);
    // Interpolate translation by the same scale ratio. A pure zoom then keeps
    // the point under its cursor fixed throughout the entire animation.
    const progress =
      Math.abs(destination.scale - camera.scale) > 1e-10
        ? (scale - camera.scale) / (destination.scale - camera.scale)
        : amount;
    camera = {
      x: camera.x + dx * progress,
      y: camera.y + dy * progress,
      scale,
      fitted: false,
    };
    paint(true);
    motionFrame = requestAnimationFrame(animateMotion);
  }

  function moveTo(next, duration) {
    if (reducedMotion) {
      snapTo(next);
      return;
    }
    destination = { ...next };
    easing = duration;
    camera.fitted = false;
    if (motionFrame === null) {
      motionTime = performance.now();
      motionFrame = requestAnimationFrame(animateMotion);
    }
  }

  function readInsets() {
    return { ...NO_INSETS, ...(insets(canvasRef.current) || {}) };
  }

  // `fullWidth` ignores the right inset; reveal handles floating panels as
  // obstacles so a node is moved only when a panel actually covers it.
  function visibleArea(i = readInsets(), { fullWidth = false } = {}) {
    const w = canvasRef.current.clientWidth;
    const h = canvasRef.current.clientHeight;
    const rightInset = fullWidth ? 0 : i.right;
    // Ignore insets that would leave too little room to show anything.
    const left = i.left + rightInset < w * 0.6 ? i.left : 0;
    const right = i.left + rightInset < w * 0.6 ? rightInset : 0;
    const top = i.top + i.bottom < h * 0.6 ? i.top : 0;
    const bottom = i.top + i.bottom < h * 0.6 ? i.bottom : 0;
    return {
      x: left,
      y: top,
      width: Math.max(1, w - left - right),
      height: Math.max(1, h - top - bottom),
    };
  }

  function fit(animate = true) {
    const b = worldRef.current.querySelector("svg").viewBox.baseVal;
    const area = visibleArea();
    const scale = Math.min(
      Math.max(1, area.width - 2 * FIT_PADDING) / b.width,
      Math.max(1, area.height - 2 * FIT_PADDING) / b.height,
      MAX_FIT_SCALE,
    );
    const next = {
      x: area.x + (area.width - b.width * scale) / 2,
      y: area.y + (area.height - b.height * scale) / 2,
      scale,
      fitted: true,
    };
    if (animate) moveTo(next, ZOOM_EASING_MS);
    else snapTo(next);
  }

  function initialCamera() {
    fit(false);
    // The whole diagram, when it fits at a scale its names stay readable at;
    // otherwise its focus, closer.
    if (camera.scale >= WHOLE_READABLE || !initialFocus.length) return;
    const anchors = initialFocus.map((id) => {
      const node = worldRef.current.querySelector(
        `.node[data-node-id="${id}"]`,
      );
      const m = node.transform.baseVal.consolidate().matrix;
      const r = node.querySelector("rect");
      return {
        x: m.e,
        y: m.f,
        w: Number(r.getAttribute("width")),
        h: Number(r.getAttribute("height")),
      };
    });
    const x =
      (Math.min(...anchors.map((n) => n.x)) +
        Math.max(...anchors.map((n) => n.x + n.w))) /
      2;
    const y =
      (Math.min(...anchors.map((n) => n.y)) +
        Math.max(...anchors.map((n) => n.y + n.h))) /
      2;
    const area = visibleArea();
    // Zoom out from 0.7 as far as the focused nodes need to fit together in
    // the visible area (beside the panel). A focus that would need less than
    // 0.5, where names stop being readable, keeps the whole diagram as fitted:
    // a view cut at a larger, still unreadable scale shows neither the whole
    // nor a part.
    const width =
      Math.max(...anchors.map((n) => n.x + n.w)) -
      Math.min(...anchors.map((n) => n.x));
    const height =
      Math.max(...anchors.map((n) => n.y + n.h)) -
      Math.min(...anchors.map((n) => n.y));
    const focusScale = Math.min(
      0.7,
      (area.width - 2 * FIT_PADDING) / Math.max(1, width),
      (area.height - 2 * FIT_PADDING) / Math.max(1, height),
    );
    if (focusScale < FOCUS_READABLE) return;
    const scale = Math.max(camera.scale, focusScale);
    // Centred on the focus, but never past the diagram's edges: a focus near an
    // edge would otherwise leave empty canvas on one side and cut the diagram off
    // on the other.
    const b = worldRef.current.querySelector("svg").viewBox.baseVal;
    const within = (offset, start, size, extent) => {
      const low = start + size - FIT_PADDING - extent * scale;
      const high = start + FIT_PADDING;
      return low > high
        ? start + (size - extent * scale) / 2
        : Math.min(high, Math.max(low, offset));
    };
    snapTo({
      scale,
      x: within(
        area.x + area.width / 2 - x * scale,
        area.x,
        area.width,
        b.width,
      ),
      y: within(
        area.y + area.height / 2 - y * scale,
        area.y,
        area.height,
        b.height,
      ),
      fitted: false,
    });
  }

  function zoomTo(
    scale,
    x = canvasRef.current.clientWidth / 2,
    y = canvasRef.current.clientHeight / 2,
    duration = ZOOM_EASING_MS,
  ) {
    scale = clampScale(scale);
    const ratio = scale / destination.scale;
    moveTo(
      {
        x: x - (x - destination.x) * ratio,
        y: y - (y - destination.y) * ratio,
        scale,
        fitted: false,
      },
      duration,
    );
  }

  function pinchZoomBy(delta, x, y) {
    // Accumulate against the target so frequent touchpad events are retained.
    zoomTo(destination.scale * Math.exp(delta), x, y);
  }

  function pan(dx, dy, duration = PAN_EASING_MS) {
    const next = {
      ...destination,
      x: destination.x + dx,
      y: destination.y + dy,
      fitted: false,
    };
    if (duration) moveTo(next, duration);
    else snapTo(next);
  }

  function clearPointers(canvas = canvasRef.current) {
    for (const id of pointers.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
    drag = null;
    canvas.classList.remove("dragging");
  }

  function restoreView(key, focusIds = []) {
    cancelMotion();
    clearPointers();
    if (activeKey) cameras.set(activeKey, { ...camera });
    initialFocus = focusIds;
    activeKey = key;
    if (cameras.has(activeKey)) {
      snapTo(cameras.get(activeKey));
    } else initialCamera();
  }

  function focusNode(id, rightInset = 0) {
    const node = worldRef.current.querySelector(`.node[data-node-id="${id}"]`);
    if (!node) return;
    cancelMotion();
    const m = node.transform.baseVal.consolidate().matrix;
    const r = node.querySelector("rect");
    const area = visibleArea();
    const freeWidth = Math.max(1, area.width - rightInset);
    const scale = Math.max(camera.scale, 0.85);
    moveTo(
      {
        scale,
        x:
          area.x +
          freeWidth / 2 -
          (m.e + Number(r.getAttribute("width")) / 2) * scale,
        y:
          area.y +
          area.height / 2 -
          (m.f + Number(r.getAttribute("height")) / 2) * scale,
        fitted: false,
      },
      ZOOM_EASING_MS,
    );
  }

  // Centres several nodes together, such as the two ends of a relation,
  // zooming out only as far as they need to fit beside each other.
  // `fill`: the nodes framed as large as fits, up to their natural size,
  // rather than kept near the reader's zoom (a folded package opened).
  function focusNodes(ids, rightInset = 0, fill = false) {
    const boxes = ids
      .map((id) =>
        worldRef.current.querySelector(`.node[data-node-id="${id}"]`),
      )
      .filter(Boolean)
      .map((node) => {
        const m = node.transform.baseVal.consolidate().matrix;
        const r = node.querySelector("rect");
        return {
          x: m.e,
          y: m.f,
          right: m.e + Number(r.getAttribute("width")),
          bottom: m.f + Number(r.getAttribute("height")),
        };
      });
    if (!boxes.length) return;
    cancelMotion();
    const left = Math.min(...boxes.map((b) => b.x)),
      top = Math.min(...boxes.map((b) => b.y)),
      right = Math.max(...boxes.map((b) => b.right)),
      bottom = Math.max(...boxes.map((b) => b.bottom));
    const area = visibleArea();
    const freeWidth = Math.max(1, area.width - rightInset);
    const fits = Math.min(
      (freeWidth - 2 * FIT_PADDING) / Math.max(1, right - left),
      (area.height - 2 * FIT_PADDING) / Math.max(1, bottom - top),
    );
    const scale = clampScale(
      fill
        ? Math.min(1, Math.max(0.3, fits))
        : Math.min(Math.max(camera.scale, 0.85), Math.max(0.3, fits)),
    );
    moveTo(
      {
        scale,
        x: area.x + freeWidth / 2 - ((left + right) / 2) * scale,
        y: area.y + area.height / 2 - ((top + bottom) / 2) * scale,
        fitted: false,
      },
      ZOOM_EASING_MS,
    );
  }

  function revealNode(id) {
    const node = worldRef.current.querySelector(`.node[data-node-id="${id}"]`);
    if (!node) return;
    const m = node.transform.baseVal.consolidate().matrix;
    const r = node.querySelector("rect");
    const left = destination.x + m.e * destination.scale;
    const top = destination.y + m.f * destination.scale;
    const width = Number(r.getAttribute("width")) * destination.scale;
    const height = Number(r.getAttribute("height")) * destination.scale;
    const i = readInsets();
    const area = visibleArea(i, { fullWidth: true });
    const shift = (start, size, origin, available) =>
      size > available - 48
        ? origin + (available - size) / 2 - start
        : start < origin + 24
          ? origin + 24 - start
          : start + size > origin + available - 24
            ? origin + available - 24 - start - size
            : 0;
    let dx = shift(left, width, area.x, area.width);
    const dy = shift(top, height, area.y, area.height);
    for (const o of i.obstacles || []) {
      const x = left + dx,
        y = top + dy;
      if (
        x >= o.right ||
        x + width <= o.left ||
        y >= o.bottom ||
        y + height <= o.top
      )
        continue;
      const room = o.left - area.x;
      if (room >= width + 48) dx = o.left - 24 - width - left;
      else if (room > 0) dx = area.x + (room - width) / 2 - left;
    }
    if (dx || dy) {
      // Keep an in-progress focus/zoom transition; reveal checks its final pose
      // so selecting a search result cannot cancel the animation that finds it.
      pan(dx, dy, motionFrame === null ? 0 : easing);
    }
  }

  function gesture() {
    const p = [...pointers.values()];
    if (p.length < 2) return null;
    return {
      x: (p[0].x + p[1].x) / 2,
      y: (p[0].y + p[1].y) / 2,
      d: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y),
    };
  }

  function attach() {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    grid = canvas.querySelector(".canvas-grid");
    gridLevel = null;
    // The layer scales about the canvas's origin, where its dots are anchored.
    if (grid)
      grid.style.transformOrigin = `${GRID_OVERHANG}px ${GRID_OVERHANG}px`;
    const cleanup = [];
    const listen = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      cleanup.push(() => target.removeEventListener(type, handler, options));
    };
    const position = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const motionPreference =
      typeof matchMedia === "function"
        ? matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    reducedMotion = motionPreference?.matches || false;
    if (motionPreference)
      listen(motionPreference, "change", (e) => {
        reducedMotion = e.matches;
        if (reducedMotion) snapTo(destination);
      });
    paint();
    listen(
      canvas,
      "wheel",
      (e) => {
        e.preventDefault();
        if (!e.deltaY) return;
        onMotion?.();
        const unit =
          e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
        const p = position(e);
        pinchZoomBy(-e.deltaY * unit * WHEEL_ZOOM_SENSITIVITY, p.x, p.y);
      },
      { passive: false },
    );
    listen(canvas, "pointerdown", (e) => {
      if (e.button !== 0) return;
      cancelMotion();
      moved = false;
      const p = position(e);
      pointers.set(e.pointerId, p);
      canvas.setPointerCapture(e.pointerId);
      drag = {
        startX: p.x,
        startY: p.y,
        lastX: p.x,
        lastY: p.y,
        moved: false,
        target: e.target,
        gesture: gesture(),
      };
      canvas.classList.add("dragging");
    });
    listen(canvas, "pointermove", (e) => {
      if (!pointers.has(e.pointerId) || !drag) return;
      const p = position(e);
      pointers.set(e.pointerId, p);
      const g = gesture();
      if (g && drag.gesture) {
        const old = drag.gesture;
        pan(g.x - old.x, g.y - old.y, DRAG_EASING_MS);
        if (old.d > 0)
          zoomTo((destination.scale * g.d) / old.d, g.x, g.y, DRAG_EASING_MS);
        drag.moved = true;
        if (!moved) onMotion?.();
        moved = true;
        drag.gesture = g;
      } else if (g) drag.gesture = g;
      else {
        const wasMoved = drag.moved;
        if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 4)
          drag.moved = true;
        if (drag.moved && !moved) onMotion?.();
        if (drag.moved) moved = true;
        if (drag.moved)
          pan(
            p.x - (wasMoved ? drag.lastX : drag.startX),
            p.y - (wasMoved ? drag.lastY : drag.startY),
            DRAG_EASING_MS,
          );
        drag.lastX = p.x;
        drag.lastY = p.y;
      }
    });
    function pointerEnd(e) {
      if (!pointers.has(e.pointerId)) return;
      if (e.type === "pointercancel") moved = true;
      pointers.delete(e.pointerId);
      if (!pointers.size) {
        if (e.type === "pointerup" && drag && !drag.moved && drag.target)
          onTap?.(drag.target);
        drag = null;
        canvas.classList.remove("dragging");
      } else {
        const p = [...pointers.values()][0];
        drag = {
          startX: p.x,
          startY: p.y,
          lastX: p.x,
          lastY: p.y,
          moved: true,
          gesture: gesture(),
        };
      }
    }
    listen(canvas, "pointerup", pointerEnd);
    listen(canvas, "pointercancel", pointerEnd);
    listen(document, "keydown", (e) => {
      if (e.target.matches("input,textarea,[contenteditable='true']")) return;
      if (e.key === "+" || e.key === "=") {
        zoomTo(destination.scale * 1.25);
        e.preventDefault();
      }
      if (e.key === "-") {
        zoomTo(destination.scale / 1.25);
        e.preventDefault();
      }
      if (e.key === "0") {
        fit();
        e.preventDefault();
      }
    });
    let safariScale = 1;
    listen(
      canvas,
      "gesturestart",
      (e) => {
        e.preventDefault();
        onMotion?.();
        cancelMotion();
        safariScale = 1;
      },
      { passive: false },
    );
    listen(
      canvas,
      "gesturechange",
      (e) => {
        e.preventDefault();
        if (!(e.scale > 0)) return;
        onMotion?.();
        const p = position(e);
        pinchZoomBy(
          Math.log(e.scale / safariScale) * PINCH_GESTURE_SENSITIVITY,
          p.x,
          p.y,
        );
        safariScale = e.scale;
      },
      { passive: false },
    );
    listen(canvas, "gestureend", (e) => e.preventDefault(), { passive: false });
    let width = canvas.clientWidth;
    let height = canvas.clientHeight;
    const observer = new ResizeObserver(() => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === width && h === height) return;
      // The details change the width without moving the canvas origin. Keep
      // entities under the cursor instead of shifting them during inspection.
      if (w !== width && h === height) {
        camera.fitted = false;
        destination.fitted = false;
        paint();
      } else if (destination.fitted) fit(false);
      else {
        cancelMotion();
        pan((w - width) / 2, (h - height) / 2, 0);
      }
      width = w;
      height = h;
    });
    observer.observe(canvas);
    return () => {
      cleanup.forEach((remove) => remove());
      observer.disconnect();
      cancelMotion();
      clearPointers(canvas);
      grid = null;
      gridLevel = null;
    };
  }

  return {
    attach,
    restoreView,
    focusNode,
    focusNodes,
    revealNode,
    hasDragged: () => moved,
    fit,
    reset: () => zoomTo(1),
    zoomBy: (factor) => zoomTo(destination.scale * factor),
  };
}
