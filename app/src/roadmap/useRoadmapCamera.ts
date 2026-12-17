// The roadmap's camera on the page: the diagram viewer's feel (packages/diagrams' camera.js: the same
// easing, wheel sensitivity and keys), moving up and down only. The wheel or a trackpad pans; Ctrl or
// ⌘ with the wheel, and a trackpad's pinch, zoom about the pointer; dragging the canvas, from anywhere
// on it, pans, and a drag never ends in a click on the node it started on. The keys + and − zoom, 0
// fits the whole roadmap. It moves the page outside React: each frame sets the world's transform and
// the grid's, then calls `onPaint` (the dates at the side); only the zoom's percentage is state, in a
// small store the readout follows. Where motion is reduced it jumps rather than glides. camera.ts has
// its limits.
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { clampCamera, leftAt, openingCamera, padding, revealCamera, widthAt, zoomAbout, zoomLimits, type Camera, type Size } from './camera';

const wheelZoom = 0.0015, panEasing = 50, dragEasing = 28, zoomEasing = 90;
/**
 * A flick: a drag let go while moving keeps going, slowing as a touch screen's scroll does (its speed
 * falls by e every `coastTime` ms), from the speed of its last `flickWindow` ms, if it moved in the last
 * `flickRest` ms and faster than `flickSpeed` px/ms.
 */
const coastTime = 325, flickWindow = 100, flickRest = 50, flickSpeed = 0.2;
/** How far a press moves before it is a drag rather than a click. */
const dragThreshold = 4;
/** The grid's dots, as the diagram canvas draws them: how far its layer reaches past the canvas, and its sizes per doubling of the zoom. */
const gridOverhang = 64, gridLevels = 8;

/** The zoom's percentage, for the readout. */
export interface ZoomStore { subscribe(listener: () => void): () => void; getSnapshot(): number }
function zoomStore() {
  let value = 100;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => value,
    set(next: number) { if (next === value) return; value = next; listeners.forEach(listener => listener()); },
  };
}

export interface RoadmapCamera {
  zoom: ZoomStore;
  zoomBy(factor: number): void;
  /** To 100%, or as near as the canvas' width lets it. */
  reset(): void;
  /** The whole roadmap. */
  fit(): void;
  /** Shows a stretch of the roadmap (from `top` to `bottom`, at 100%) whole. */
  reveal(top: number, bottom: number): void;
  /** Draws the page where the camera is, after what moves with it has changed. */
  repaint(): void;
}

const typing = (target: EventTarget | null) => target instanceof Element && !!target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

export function useRoadmapCamera({ canvas, surface, world, grid, content, dates, openKey, today, onPaint }: {
  canvas: RefObject<HTMLDivElement | null>; world: RefObject<HTMLDivElement | null>; grid: RefObject<HTMLDivElement | null>;
  /** What the wheel, a drag and a pinch move the camera over: the canvas and what stands beside it, from the same top; the canvas by default. */
  surface?: RefObject<HTMLDivElement | null>;
  /** The roadmap's size at 100%, and the room its dates take at its left. */
  content: Size; dates: number;
  /** What the roadmap shows: when it changes, the camera opens at the newest end again. */
  openKey: string;
  /** Where today is on the roadmap, at 100%. */
  today: number;
  onPaint(camera: Camera, left: number): void;
}): RoadmapCamera {
  const paintRef = useRef(onPaint), datesRef = useRef(dates);
  useLayoutEffect(() => { paintRef.current = onPaint; datesRef.current = dates; });
  const camera = useMemo(() => {
    const zoom = zoomStore();
    let current: Camera = { y: 0, scale: 1 }, target = current;
    let size: Size = { width: 1, height: 1 }, view: Size = { width: 1, height: 1 };
    let frame: number | null = null, time = 0, easing = panEasing, reduced = false, fitted = false, gridLevel = 0;
    let glide: number | null = null;

    const paint = () => {
      const left = leftAt(current.scale, datesRef.current);
      const layer = world.current, dots = grid.current, element = canvas.current;
      if (layer) layer.style.transform = `translate3d(${left}px, ${current.y}px, 0) scale(${current.scale})`;
      // The canvas narrows as the roadmap zooms out, so what stands beside it stays against it.
      if (element) element.style.inlineSize = widthAt(current.scale, size, datesRef.current) + 'px';
      if (dots) {
        // The diagram canvas' dots (camera.js's paint): rastered at one of eight sizes per doubling of the
        // zoom and scaled the rest of the way, thinned out far out, two densities blended across a
        // threshold; panning only moves the layer, so nothing repaints.
        const level = 2 ** (Math.floor(Math.log2(current.scale) * gridLevels) / gridLevels);
        const step = 20 * 2 ** Math.ceil(Math.log2(16 / (20 * level)));
        const raster = step * level, spacing = step * current.scale;
        // A dot's centre on a pixel's centre: a gradient is sampled at pixels' centres, so a dot this
        // small centred on a pixel's corner would not show at all, and a background's place is rounded
        // to whole pixels. So the layer moves by whole pixels, and each dot stands half a pixel into its
        // tile, the tiles starting where the diagram canvas' dots stand.
        const phase = (value: number) => Math.round(((value % spacing) + spacing) % spacing);
        if (gridLevel !== level) {
          gridLevel = level;
          const fine = Math.max(0, Math.min(1, raster / 16 - 1));
          dots.style.backgroundImage = [fine, 1 - fine].map(opacity => `radial-gradient(circle at 0.5px 0.5px, color-mix(in srgb, var(--roadmap-grid) ${opacity * 100}%, transparent) 0.7px, transparent 0.7px)`).join(', ');
          dots.style.backgroundSize = `${raster / 2}px ${raster / 2}px, ${raster}px ${raster}px`;
        }
        dots.style.transform = `translate3d(${phase(left)}px, ${phase(current.y)}px, 0) scale(${current.scale / level})`;
      }
      zoom.set(Math.round(current.scale * 100));
      paintRef.current(current, left);
    };
    const settle = () => { if (world.current) world.current.style.willChange = ''; };
    const halt = () => { if (glide !== null) cancelAnimationFrame(glide); glide = null; };
    const stop = () => {
      halt();
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      target = current;
      settle();
    };
    const snap = (next: Camera) => { stop(); current = target = clampCamera(next, size, view); paint(); };
    const step = (now: number) => {
      const elapsed = Math.max(0, Math.min(now - time, 64));
      time = now;
      const gap = Math.log(target.scale / current.scale), dy = target.y - current.y;
      if (Math.abs(dy) < 0.05 && Math.abs(gap) < 0.0001) { current = target; frame = null; paint(); settle(); return; }
      const amount = 1 - Math.exp(-elapsed / easing);
      const scale = current.scale * Math.exp(gap * amount);
      // The place moves by the same share as the zoom, so a zoom keeps the point under the pointer still throughout.
      const progress = Math.abs(target.scale - current.scale) > 1e-10 ? (scale - current.scale) / (target.scale - current.scale) : amount;
      current = { y: current.y + dy * progress, scale };
      paint();
      frame = requestAnimationFrame(step);
    };
    const move = (next: Camera, duration: number) => {
      fitted = false;
      next = clampCamera(next, size, view);
      if (reduced) { snap(next); return; }
      target = next;
      easing = duration;
      if (frame === null) {
        // Rastered at rest, so its text is sharp at the zoom it stops at; a layer of its own while it moves.
        if (world.current) world.current.style.willChange = 'transform';
        time = performance.now();
        frame = requestAnimationFrame(step);
      }
    };
    const zoomTo = (scale: number, at = view.height / 2, duration = zoomEasing) => {
      halt();
      const { min, max } = zoomLimits(size, view);
      move(zoomAbout(target, Math.min(max, Math.max(min, scale)), at), duration);
    };
    const pan = (dy: number, duration = panEasing) => move({ ...target, y: target.y + dy }, duration);
    const fit = () => { zoomTo(zoomLimits(size, view).min); fitted = true; };
    /** Keeps moving at a flick's speed (px/ms), slowing, until it stops or the roadmap's end holds it. */
    const coast = (speed: number) => {
      halt();
      if (reduced) return;
      let last = performance.now();
      const tick = (now: number) => {
        const elapsed = Math.max(0, Math.min(now - last, 64)), before = target.y;
        last = now;
        pan(speed * elapsed, dragEasing);
        speed *= Math.exp(-elapsed / coastTime);
        glide = Math.abs(speed) < 0.02 || (elapsed > 0 && target.y === before) ? null : requestAnimationFrame(tick);
      };
      glide = requestAnimationFrame(tick);
    };

    /** Follows the canvas' size and the roadmap's; opens at the newest end when asked to. */
    const measure = (next: Size, open: number | null) => {
      const element = canvas.current;
      if (!element) return;
      size = next;
      // Its width at 100%, however narrow it is zoomed out: how far it zooms in does not follow the zoom.
      view = { width: size.width + 2 * padding, height: element.clientHeight || 1 };
      if (open !== null) snap(openingCamera(size, view, open));
      else snap(fitted ? { ...target, scale: zoomLimits(size, view).min } : target);
    };

    const attach = () => {
      const element = canvas.current!, input = surface?.current ?? element;
      const cleanup: (() => void)[] = [];
      const listen = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions, on: HTMLElement = input) => {
        on.addEventListener(type, handler, options);
        cleanup.push(() => on.removeEventListener(type, handler, options));
      };
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      reduced = motion.matches;
      const follow = (event: MediaQueryListEvent) => { reduced = event.matches; if (reduced) snap(target); };
      motion.addEventListener('change', follow);
      cleanup.push(() => motion.removeEventListener('change', follow));
      const heightOf = (event: { clientY: number }) => event.clientY - element.getBoundingClientRect().top;

      // The wheel zooms about the pointer, as on a diagram; with Ctrl (or ⌘) it is the window's, which
      // zooms the whole interface as a browser does.
      listen('wheel', event => {
        if (event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        halt();
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.height : 1;
        if (event.deltaY) zoomTo(target.scale * Math.exp(-event.deltaY * unit * wheelZoom), heightOf(event));
      }, { passive: false });

      // A press pans once it moves; until then it is the node's (or the canvas'), so a click opens the node.
      const pointers = new Map<number, number>();
      let drag: { id: number; start: number; last: number; moved: boolean; moves: { at: number; time: number }[] } | null = null;
      let pinch: { middle: number; distance: number } | null = null;
      // A press that caught a flick only catches it: its click opens nothing.
      let swallow = false, caught = false;
      const pinchOf = (): { middle: number; distance: number } | null => {
        const heights = [...pointers.values()];
        return heights.length < 2 ? null : { middle: (heights[0] + heights[1]) / 2, distance: Math.abs(heights[1] - heights[0]) };
      };
      listen('pointerdown', event => {
        if (event.button !== 0 || (event.target as Element).closest('.roadmap-zoom')) return;
        pointers.set(event.pointerId, heightOf(event));
        // A press catches the roadmap where a flick left it moving.
        if (glide !== null) { stop(); caught = true; }
        if (pointers.size === 1) drag = { id: event.pointerId, start: heightOf(event), last: heightOf(event), moved: false, moves: [] };
        else { pinch = pinchOf(); stop(); }
      });
      listen('pointermove', event => {
        if (!pointers.has(event.pointerId)) return;
        const at = heightOf(event);
        pointers.set(event.pointerId, at);
        if (pinch) {
          const next = pinchOf();
          if (!next) return;
          if (pinch.distance > 0 && next.distance > 0) zoomTo(target.scale * next.distance / pinch.distance, next.middle, dragEasing);
          pan(next.middle - pinch.middle, dragEasing);
          pinch = next;
          return;
        }
        if (!drag || drag.id !== event.pointerId) return;
        if (!drag.moved && Math.abs(at - drag.start) > dragThreshold) {
          drag.moved = true;
          input.setPointerCapture(event.pointerId);
          input.classList.add('is-dragging');
        }
        if (drag.moved) pan(at - drag.last, dragEasing);
        drag.last = at;
        drag.moves = [...drag.moves.filter(item => event.timeStamp - item.time < flickWindow), { at, time: event.timeStamp }];
      });
      const end = (event: PointerEvent) => {
        if (!pointers.delete(event.pointerId)) return;
        // Let go while moving: it coasts on.
        if (event.type === 'pointerup' && drag?.moved && drag.id === event.pointerId && !pinch) {
          const moves = drag.moves.filter(item => event.timeStamp - item.time < flickWindow), first = moves[0], last = moves.at(-1);
          const speed = first && last && last.time > first.time && event.timeStamp - last.time < flickRest ? (last.at - first.at) / (last.time - first.time) : 0;
          if (Math.abs(speed) > flickSpeed) coast(speed);
        }
        if (drag?.moved || pinch || caught) {
          caught = false;
          swallow = true;
          setTimeout(() => { swallow = false; });
        }
        if (pointers.size < 2) pinch = null;
        if (!pointers.size) { drag = null; input.classList.remove('is-dragging'); }
      };
      listen('pointerup', end);
      listen('pointercancel', end);
      listen('click', event => { if (swallow) { event.preventDefault(); event.stopPropagation(); swallow = false; } }, { capture: true });
      // The canvas never scrolls: the camera moves it. Focus may scroll it to show a node, which the page shows by the camera instead.
      listen('scroll', () => { element.scrollTop = 0; element.scrollLeft = 0; }, undefined, element);

      const key = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
        if (event.key === '+' || event.key === '=') zoomTo(target.scale * 1.25);
        else if (event.key === '-') zoomTo(target.scale / 1.25);
        else if (event.key === '0') fit();
        else return;
        event.preventDefault();
      };
      window.addEventListener('keydown', key);
      cleanup.push(() => window.removeEventListener('keydown', key));

      // Its height alone: its width is the camera's own, set as it zooms.
      const observer = new ResizeObserver(() => { if (element.clientHeight !== view.height) measure(size, null); });
      observer.observe(element);
      cleanup.push(() => observer.disconnect());
      return () => { cleanup.forEach(remove => remove()); stop(); };
    };

    return {
      attach, measure,
      controls: {
        zoom,
        zoomBy: (factor: number) => zoomTo(target.scale * factor),
        reset: () => zoomTo(1),
        fit,
        // A flick still coasting stops: it would carry what is shown out of view again.
        reveal: (top: number, bottom: number) => { halt(); move(revealCamera(target, top, bottom, size, view), zoomEasing); },
        repaint: paint,
      } satisfies RoadmapCamera,
    };
  }, [canvas, surface, world, grid]);

  useLayoutEffect(() => camera.attach(), [camera]);
  // Opens at the newest end for each thing shown; otherwise keeps its place as the roadmap changes.
  const opened = useRef<string | null>(null);
  useLayoutEffect(() => {
    const open = opened.current !== openKey;
    opened.current = openKey;
    camera.measure(content, open ? today : null);
  }, [camera, content, openKey, today]);
  return camera.controls;
}
