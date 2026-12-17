// The roadmap's camera, as numbers: how far it zooms, where the roadmap stands across the canvas, and
// how it pans and zooms up and down. It moves up and down only: across, the roadmap stays at the canvas' left, beside the chart of its tokens, and
// it never zooms in further than its width fits the canvas (nor past 100%), so it never needs panning
// sideways. Out, it zooms until the whole roadmap fits the canvas' height. Pure, so it is unit-tested;
// useRoadmapCamera moves the page with it.

/** A size in pixels: the canvas', or the roadmap's at 100%. */
export interface Size { width: number; height: number }
/** Where the roadmap's top stands on the canvas, and its zoom (1 is 100%). */
export interface Camera { y: number; scale: number }

/** The room kept between the roadmap and the canvas' edges, and the least zoom whatever the roadmap's size. */
export const padding = 24;
const leastScale = 0.05;

/** How far the camera zooms: in, until the roadmap is as wide as the canvas or at 100%; out, until all of it fits the canvas' height. */
export function zoomLimits(content: Size, view: Size): { min: number; max: number } {
  const max = Math.max(leastScale, Math.min(1, (view.width - 2 * padding) / Math.max(1, content.width)));
  const fit = (view.height - 2 * padding) / Math.max(1, content.height);
  return { min: Math.max(leastScale, Math.min(max, fit)), max };
}

/**
 * Where the roadmap's left edge stands at a zoom: at the canvas' left, its dates' room (`dates`, at
 * 100%) kept whole as it zooms out, since the dates do not zoom.
 */
export function leftAt(scale: number, dates: number): number {
  return dates * Math.max(0, 1 - scale);
}

/** How wide the canvas is at a zoom: as wide as the roadmap there, so what stands beside it stays against it. */
export function widthAt(scale: number, content: Size, dates: number): number {
  return leftAt(scale, dates) + content.width * scale + 2 * padding;
}

/**
 * The camera brought within its limits: the zoom between them, and the roadmap kept on the canvas,
 * its ends no further in than the padding, or centred where all of it fits.
 */
export function clampCamera({ y, scale }: Camera, content: Size, view: Size): Camera {
  const { min, max } = zoomLimits(content, view);
  scale = Math.min(max, Math.max(min, scale));
  const height = content.height * scale;
  if (height <= view.height - 2 * padding) return { y: (view.height - height) / 2, scale };
  return { y: Math.min(padding, Math.max(view.height - padding - height, y)), scale };
}

/** The camera zoomed to `scale` about a height on the canvas (`at`), which stays where it is. */
export function zoomAbout(camera: Camera, scale: number, at: number): Camera {
  return { y: at - (at - camera.y) * scale / camera.scale, scale };
}

/**
 * Where the roadmap opens: at its widest zoom, at its newest end (its bottom on the canvas' bottom),
 * with today no higher than a third of the way down, so the work of the last days shows above it.
 */
export function openingCamera(content: Size, view: Size, today: number): Camera {
  const { max } = zoomLimits(content, view);
  const end = view.height - padding - content.height * max;
  return clampCamera({ y: Math.max(end, view.height / 3 - today * max), scale: max }, content, view);
}

/** The camera moved up or down just enough to show a stretch of the roadmap (`top` to `bottom`, at 100%) whole. */
export function revealCamera(camera: Camera, top: number, bottom: number, content: Size, view: Size): Camera {
  const start = camera.y + top * camera.scale, end = camera.y + bottom * camera.scale;
  const shift = start < padding ? padding - start : end > view.height - padding ? Math.max(padding - start, view.height - padding - end) : 0;
  return clampCamera({ ...camera, y: camera.y + shift }, content, view);
}
