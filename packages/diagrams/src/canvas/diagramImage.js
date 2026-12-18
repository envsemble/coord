const THEME_VARS = [
  "--canvas",
  "--surface",
  "--text",
  "--diagram-border",
  "--diagram-divider",
  "--diagram-edge",
  "--diagram-inheritance",
  "--diagram-label",
  "--diagram-muted",
  "--diagram-attribute",
  "--change-added",
  "--change-modified",
  "--change-removed",
];

// Each theme colour as `element` resolves it, its theme's light-dark() choice
// and any color-mix() included, so the image and the downloaded file need no
// stylesheet. Unset colours are left out, for the SVG's own fallbacks.
export function resolvedColours(element) {
  const declared = getComputedStyle(element);
  const probe = document.createElement("span");
  probe.hidden = true;
  element.appendChild(probe);
  const colours = new Map();
  for (const name of THEME_VARS) {
    if (!declared.getPropertyValue(name).trim()) continue;
    probe.style.color = `var(${name})`;
    colours.set(name, getComputedStyle(probe).color);
  }
  probe.remove();
  return colours;
}

/**
 * A diagram's SVG markup, in the theme colours of `colours`
 * (resolvedColours), as two documents: `image`, complete on an opaque
 * background, to download, and `drawing`, transparent so the canvas's grid
 * shows through, with what is unchanged faded when `fade`, as on screen.
 */
export function themedSVG(svgSource, colours, fade = false) {
  // The normal static rendering, independent of hover/selection.
  const svg = new DOMParser().parseFromString(
    svgSource,
    "image/svg+xml",
  ).documentElement;
  for (const [name, colour] of colours) svg.style.setProperty(name, colour);
  svg
    .querySelectorAll(".selected,.dimmed")
    .forEach((n) => n.classList.remove("selected", "dimmed"));
  // As on screen (canvas.css): what is unchanged fades, its shapes and lines
  // most, its text less.
  const unchanged = '[data-change="unchanged"]';
  const faded = fade
    ? [
        ...svg.querySelectorAll(
          `${unchanged} :is(rect,path,line,polyline,polygon)`,
        ),
      ].map((element) => [element, "0.4"])
    : [];
  if (fade)
    for (const text of svg.querySelectorAll(`${unchanged} text`))
      faded.push([text, "0.72"]);
  for (const [element, opacity] of faded)
    element.setAttribute("opacity", opacity);
  const serializer = new XMLSerializer();
  const drawing = serializer.serializeToString(svg);
  const background = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "rect",
  );
  background.setAttribute("width", svg.viewBox.baseVal.width);
  background.setAttribute("height", svg.viewBox.baseVal.height);
  background.setAttribute("fill", colours.get("--canvas") ?? "#ffffff");
  svg.insertBefore(background, svg.firstChild);
  for (const [element] of faded) element.removeAttribute("opacity");
  return { drawing, image: serializer.serializeToString(svg) };
}

/** How many times its own size a PNG export draws the diagram. */
export const PNG_SCALE = 4;
// Within what browsers can draw on one canvas (Chromium and Firefox refuse
// sides past 32767 pixels, Safari areas past about 16.7 million pixels on
// some devices; 64 million keeps the PNG's memory reasonable elsewhere).
const MAX_SIDE = 16384;
const MAX_PIXELS = 64_000_000;

/**
 * The scale a `width` × `height` diagram is drawn at in a PNG: PNG_SCALE,
 * or less when that would make a canvas too large to draw.
 */
export function pngScale(width, height) {
  return Math.min(
    PNG_SCALE,
    MAX_SIDE / Math.max(width, height, 1),
    Math.sqrt(MAX_PIXELS / Math.max(width * height, 1)),
  );
}

/**
 * A PNG of the SVG at `url` (a blob URL of a complete image, such as
 * themedSVG's `image`), drawn at pngScale of its own size so its lines and
 * text stay sharp when zoomed or printed.
 */
export async function svgToPNG(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const scale = pngScale(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser could not draw the PNG.");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("The PNG could not be made.")),
      "image/png",
    ),
  );
}

/** A PNG of SVG markup, as svgToPNG draws it. */
export async function svgMarkupToPNG(markup) {
  const url = URL.createObjectURL(
    new Blob([markup], { type: "image/svg+xml" }),
  );
  try {
    return await svgToPNG(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
