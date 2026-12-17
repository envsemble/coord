// The hero's field on the page: field.ts's columns drawn as the logo's cube, over and over, by one
// fragment shader behind the heading. It runs only while it can be seen, at the screen's own pace, and
// leaves the page as it was where there is no WebGL or the visitor asked for less motion (one still frame).
import { createField, drop, fieldSize, hill, maxHeight, paint, step, stepsPerSecond } from './field.ts';

const vertex = 'attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }';

// True isometric: a cell's two edges run down to the right and down to the left, its height straight up,
// so the ray through a pixel that meets the ground at (a, b) is (a + z, b + z, z). Each ray starts as
// high as the tallest column and walks down through the cells under it until it meets a column's top
// or the wall it came in through: the wall facing right (crossed along x) or facing left (along y).
const fragment = `
precision highp float;
uniform sampler2D field;
uniform vec2 size, jitter[4];
uniform vec4 quiet;
uniform vec3 page, ink, work, turn;
uniform float cell, top, rays, line, feather, header;
const float cells = ${fieldSize.toFixed(1)};

float level(vec4 texel) { return (texel.r * 65280.0 + texel.a * 255.0) * ${(maxHeight / 65535).toExponential(8)}; }
vec4 column(vec2 at) { return texture2D(field, (at + 0.5) / cells); }
// A line along an edge, by how far the pixel is from it (in cells) and how far this face stands over
// the one beyond it: a faint seam between level neighbours, a crest over a lower one, none under a taller.
float stroke(float away, float over) {
  float strength = over < 0.0 ? 0.06 * clamp(1.0 + over * 5.0, 0.0, 1.0) : 0.06 + 0.2 * clamp(over * 2.0, 0.0, 1.0);
  return strength * clamp(0.5 + line - away * 0.866 * cell, 0.0, 1.0);
}
// The shadow a taller neighbour's wall lays on a top, by the distance from it.
float shadow(float away, float under) { return clamp(under, 0.0, 1.0) * exp(-4.5 * away); }

vec3 look(vec2 at, float hush) {
  vec2 from = (at - 0.5 * size) / cell;
  vec2 place = vec2(from.y + from.x * 0.57735, from.y - from.x * 0.57735) + 0.5 * cells + top;
  vec2 here = floor(place), spot = place - here;
  float z = top, before = 0.0, tall = 0.0, face = 0.0;
  vec4 found;
  for (int i = 0; i < 11; i++) {
    found = column(here);
    tall = level(found);
    if (z <= tall) break;
    float next = min(spot.x, spot.y);
    if (z - next <= tall) { spot -= z - tall; z = tall; face = 0.0; break; }
    z -= next;
    before = tall;
    if (spot.x < spot.y) { here.x -= 1.0; spot = vec2(1.0, spot.y - next); face = 1.0; }
    else { here.y -= 1.0; spot = vec2(spot.x - next, 1.0); face = 2.0; }
  }

  // Lit as work or as the visitor's turn; near the text only a ghost of that, which the text stays clear over.
  float glow = max(found.g, found.b);
  glow = glow * glow * (3.0 - 2.0 * glow) * (1.0 - 0.9 * hush);
  vec3 tint = mix(work, turn, found.b / (found.g + found.b + 0.001));
  // A taller column catches more light, though hardly any near the text.
  float lift = clamp(tall - 0.3, -0.2, 2.5) * (1.0 - 0.85 * hush);
  vec3 plain, lit;
  float shade = 1.0, mark = 0.0;
  if (face < 0.5) {
    float left = level(column(here - vec2(1.0, 0.0))), right = level(column(here + vec2(1.0, 0.0)));
    float back = level(column(here - vec2(0.0, 1.0))), front = level(column(here + vec2(0.0, 1.0)));
    plain = mix(page, ink, 0.05 + 0.05 * lift);
    lit = tint;
    shade -= 0.4 * max(max(shadow(spot.x, left - tall), shadow(1.0 - spot.x, right - tall)), max(shadow(spot.y, back - tall), shadow(1.0 - spot.y, front - tall)));
    mark = max(max(stroke(spot.x, tall - left), stroke(1.0 - spot.x, tall - right)), max(stroke(spot.y, tall - back), stroke(1.0 - spot.y, tall - front)));
  } else {
    // A wall: the logo's bright left face or its dark right one, darker towards its foot, with its top
    // edge and the corner it shares with the column's other wall drawn.
    float along = face < 1.5 ? spot.y : spot.x;
    plain = face < 1.5 ? page * (0.74 + 0.03 * lift) : mix(page, ink, 0.02 + 0.03 * lift);
    lit = face < 1.5 ? mix(page * 0.6, tint, 0.26) : tint * 0.68;
    shade -= 0.34 * exp(-2.6 * (z - before));
    mark = max(stroke(tall - z, tall - before), stroke(1.0 - along, 0.0));
  }
  // The lit colours are brightest on the tallest columns: a hill's top, a ring's crest.
  vec3 colour = mix(plain, lit * (0.84 + 0.16 * clamp(lift, 0.0, 1.0)), glow) * shade;
  return mix(colour, mix(ink, mix(tint, ink, 0.45), glow), min(1.0, mark * (1.0 + 2.2 * glow)) * (1.0 - 0.5 * hush));
}

void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  // The text block is a calm clearing: the field under and near it is fainter and all but unlit.
  vec2 off = abs(at - quiet.xy) - quiet.zw;
  // So is the header, which ends a little over halfway to the hero.
  float hush = max(1.0 - smoothstep(0.0, feather, length(max(off, 0.0)) + min(max(off.x, off.y), 0.0)), 1.0 - smoothstep(0.6 * header, 0.95 * header, at.y));
  vec3 colour = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= rays) break;
    colour += look(at + jitter[i], hush);
  }
  // It comes out of the page under the header, and is never quite black or flat: a little grain stops the dark fades banding.
  float there = (1.0 - 0.5 * hush) * mix(0.45, 1.0, smoothstep(0.0, 0.32 * size.y, at.y));
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(mix(page, colour / rays, there) + grain / 255.0, 1.0);
}`;

/** Where each of a pixel's rays goes, for one, two and four of them. */
const jitters: Record<number, number[]> = {
  1: [0, 0, 0, 0, 0, 0, 0, 0],
  2: [0.25, 0.25, -0.25, -0.25, 0, 0, 0, 0],
  4: [0.125, 0.375, -0.375, 0.125, -0.125, -0.375, 0.375, -0.125],
};
const tokens = { ink: 'var(--env-color-fg-default)', work: 'var(--env-color-fg-success)', turn: 'var(--env-color-fg-warning)' };

/**
 * Draw the field on `canvas`, behind `hero` (whose other children are the text it stays calm under),
 * until the returned function is called. Without WebGL it does nothing, and the canvas stays hidden.
 */
export function startHeroField(canvas: HTMLCanvasElement, hero: HTMLElement): () => void {
  // A background is not worth a laptop's second GPU, nor a processor drawing in a GPU's place.
  const context = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  // The shader needs more precision than a GPU without highp floats has.
  if (!context || !swatch || !context.getShaderPrecisionFormat(context.FRAGMENT_SHADER, context.HIGH_FLOAT)?.precision) return () => {};
  // A browser that hides a canvas's pixels from the page (against fingerprinting) hands back other colours
  // than the page's, and the field would be drawn in those. A shade or two off is such a browser's noise, and harmless.
  swatch.fillStyle = 'rgb(40 120 200)';
  swatch.fillRect(0, 0, 1, 1);
  if (swatch.getImageData(0, 0, 1, 1).data.slice(0, 3).some((part, index) => Math.abs(part - [40, 120, 200][index]!) > 4)) return () => {};
  const gl = context, field = createField(), listening = new AbortController(), reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hold = { signal: listening.signal, passive: true };

  // The canvas on the page (CSS pixels, from the page's corner, so scrolling changes none of it), a cell's
  // edge, and the canvas's own pixels to a CSS pixel. All are read when the layout changes, never in a frame.
  let left = 0, above = 0, width = 0, height = 0, edge = 28, dense = 1, rays = 4, scale = 1;
  // The text the field stays calm under, and where the hero starts under the header, both from the canvas's corner.
  const text = { left: 0, top: 0, right: 0, bottom: 0 };
  let start = 0, scrollLeft = scrollX, scrollTop = scrollY;
  // The pointer, where the window has it, and a touch that may yet be a tap.
  let pointing = false, pointX = 0, pointY = 0, tap = -1, tapX = 0, tapY = 0;
  let program: WebGLProgram | null = null, texture: WebGLTexture | null = null, corners: WebGLBuffer | null = null;
  let uniforms: Record<string, WebGLUniformLocation | null> = {};
  let lost = false, seen = false, request = 0, last = 0, drawn = 0, owed = 0, clock = 0, nextDrop = 0.6, slow = 0, frames = 0, live = false;
  // Whether this GPU was given fewer rays than its screen asks for, the layout as last measured, and a measuring that is due.
  let lowered = false, laid = '', due = 0;
  // Places in the field, written afresh and never made anew in a frame: where something drops, and where the pointer is.
  const dropAt = { x: 0, y: 0 }, pointerAt = { x: 0, y: 0 };

  /** A CSS colour as the shader takes it. A 2D canvas reads any notation the browser computes. */
  const colour = (css: string) => {
    swatch.fillStyle = css;
    swatch.fillRect(0, 0, 1, 1);
    const [red, green, blue] = swatch.getImageData(0, 0, 1, 1).data;
    return [red! / 255, green! / 255, blue! / 255];
  };

  /** Everything the context holds, made at the start and again when a lost context comes back. */
  const setup = () => {
    program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      // A context lost meanwhile makes nothing.
      if (!program || !shader) return false;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (import.meta.env.DEV && !gl.isContextLost() && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, 'corner');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fieldSize, fieldSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, field.pixels);
    uniforms = Object.fromEntries(['size', 'jitter', 'quiet', 'page', 'ink', 'work', 'turn', 'cell', 'top', 'rays', 'line', 'feather', 'header'].map(name => [name, gl.getUniformLocation(program!, name)]));
    // The page's own colours, as the browser computes them here: its fill, its text, and envUI's for work going well and for a warning.
    gl.uniform3fv(uniforms.page!, colour(getComputedStyle(document.body).backgroundColor));
    for (const [name, token] of Object.entries(tokens)) {
      canvas.style.color = token;
      gl.uniform3fv(uniforms[name]!, colour(getComputedStyle(canvas).color));
    }
    canvas.style.color = '';
    return true;
  };

  /** A place on the page as a place in the field, `lift` cells above its ground: what is drawn there. */
  const locate = (pageX: number, pageY: number, lift: number, place = dropAt) => {
    const across = (pageX - left - width / 2) / edge * 0.57735, down = (pageY - above - height / 2) / edge;
    place.x = down + across + fieldSize / 2 + lift;
    place.y = down - across + fieldSize / 2 + lift;
    return place;
  };
  const within = (pageX: number, pageY: number) => pageX >= left && pageX < left + width && pageY >= above && pageY < above + height;

  const draw = () => {
    gl.uniform1f(uniforms.top!, paint(field, clock) + 0.02);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, fieldSize, fieldSize, gl.RGBA, gl.UNSIGNED_BYTE, field.pixels);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!live) canvas.dataset.live = '';
    live = true;
  };

  /** The canvas's own pixels, for its size on the page and what this GPU keeps up with. */
  const fit = () => {
    const wide = Math.max(1, Math.round(width * dense * scale)), high = Math.max(1, Math.round(height * dense * scale));
    // Sizing a canvas makes its buffer anew, so it is sized only when its size changes.
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = wide;
      canvas.height = high;
    }
    // A browser may make the buffer smaller than it was asked to, on a very large screen.
    const ratio = gl.drawingBufferWidth / Math.max(1, width);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(uniforms.size!, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(uniforms.cell!, edge * ratio);
    gl.uniform1f(uniforms.line!, Math.max(0.55, 0.5 * ratio));
    gl.uniform1f(uniforms.feather!, Math.min(4.5 * edge, 0.2 * width) * ratio);
    gl.uniform1f(uniforms.header!, start * ratio);
    gl.uniform1f(uniforms.rays!, rays);
    gl.uniform2fv(uniforms.jitter!, jitters[rays]!);
    gl.uniform4f(uniforms.quiet!, (text.left + text.right) / 2 * ratio, (text.top + text.bottom) / 2 * ratio, (text.right - text.left) / 2 * ratio, (text.bottom - text.top) / 2 * ratio);
  };

  /**
   * Read the layout: the canvas reaches from the page's top to a little under the hero's text, across the page.
   * Nothing is drawn again for a layout that has not changed, unless `anew` (a context that came back).
   */
  const measure = (anew = false) => {
    const box = canvas.getBoundingClientRect();
    text.left = text.top = Infinity;
    text.right = text.bottom = -Infinity;
    for (const child of hero.children) {
      if (child === canvas) continue;
      const part = child.getBoundingClientRect();
      text.left = Math.min(text.left, part.left - box.left);
      text.top = Math.min(text.top, part.top - box.top);
      text.right = Math.max(text.right, part.right - box.left);
      text.bottom = Math.max(text.bottom, part.bottom - box.top);
    }
    start = hero.getBoundingClientRect().top - box.top;
    canvas.style.setProperty('--hero-end', text.bottom + 'px');
    left = box.left + scrollX;
    above = box.top + scrollY;
    width = box.width;
    height = canvas.clientHeight;
    dense = Math.min(devicePixelRatio, 2);
    // A denser screen has more pixels to a cell, and needs fewer rays to each.
    rays = lowered ? Math.min(rays, dense > 1.4 ? 2 : 4) : dense > 1.4 ? 2 : 4;
    // A cell grows with the window, and further where the grid would otherwise end inside a very wide one.
    const across = height / 2 + width / 3.46;
    edge = Math.max(Math.min(34, Math.max(24, width / 50)), across / (fieldSize / 2 - 6));
    // Only the cells the canvas shows, and a few around them, are worked out: a wave turns back at their rim, faint by then.
    field.inset = Math.max(0, Math.floor(fieldSize / 2 - across / edge - 14));
    if (lost || !program) return;
    const layout = [left, above, width, height, start, dense, text.left, text.top, text.right, text.bottom].join();
    if (layout === laid && !anew) return;
    laid = layout;
    fit();
    // Sizing a canvas clears it, so it is drawn again at once.
    if (reduced.matches) still();
    else draw();
  };
  /** Measure before the next frame, once, however many things changed size. */
  const remeasure = () => {
    due ||= requestAnimationFrame(() => {
      due = 0;
      measure();
    });
  };

  /** One still frame, for a visitor who asked for less motion: the plain with one ring caught on its way out. */
  const still = () => {
    for (const cells of [field.ripple, field.rippleSpeed, field.raised, field.raisedSpeed]) cells.fill(0);
    clock = 0;
    nextDrop = 0.6;
    const place = locate(left + width * 0.8, above + text.top, 0.3);
    drop(field, place.x, place.y, 1.2);
    // On a narrow page the ring is caught sooner, while it still fits.
    for (let steps = Math.min(75, 2.4 * width / edge); steps > 0; steps--) step(field, null);
    draw();
  };

  /** Something drops in by itself now and then, away from the text: an agent at work. */
  const work = () => {
    for (let tries = 0; tries < 6; tries++) {
      const x = Math.random() * width, y = (0.12 + 0.7 * Math.random()) * height, margin = 2 * edge;
      if (x > text.left - margin && x < text.right + margin && y > text.top - margin && y < text.bottom + margin) continue;
      const place = locate(left + x, above + y, 0.3);
      drop(field, place.x, place.y, 0.4 + 0.35 * Math.random());
      return;
    }
  };

  /** A frame: the steps the time since the last one owes, however long that was, then the picture. */
  const frame = (now: number) => {
    request = requestAnimationFrame(frame);
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    const pageX = pointX + scrollLeft, pageY = pointY + scrollTop;
    // The hill's top is under the pointer, so its foot is that far in front of it.
    const pointer = pointing && within(pageX, pageY) ? locate(pageX, pageY, 0.72 * hill, pointerAt) : null;
    for (owed += elapsed * stepsPerSecond; owed >= 1; owed--) {
      step(field, pointer);
      clock += 1 / stepsPerSecond;
      if (clock >= nextDrop) {
        nextDrop = clock + 2.6 + 3.4 * Math.random();
        work();
      }
    }
    // A GPU that cannot keep up (most of thirty frames in a row under some 45 a second, so not one hitch)
    // gets fewer rays, then fewer pixels, and is not asked for more again. A browser that holds its frames
    // to thirty a second by itself (a phone saving power) looks the same from here, and gets the same.
    if (elapsed > 0.022) slow++;
    if (++frames === 30) {
      const spare = rays > (dense > 1.4 ? 1 : 2);
      if (slow > 20 && (spare || scale > 0.6)) {
        if (spare) { rays /= 2; lowered = true; }
        else scale *= 0.75;
        fit();
      }
      frames = slow = 0;
    }
    // A screen faster than some 100 frames a second gets every second or third of them: the field moves no faster for more.
    if (now - drawn < 10) return;
    drawn = now;
    draw();
  };

  /** Run while there is something to see and the visitor has not asked for stillness; stop otherwise. */
  const pace = () => {
    const run = seen && !document.hidden && !reduced.matches && !lost && program !== null;
    if (run && !request) {
      last = performance.now();
      drawn = frames = slow = 0;
      request = requestAnimationFrame(frame);
    } else if (!run && request) {
      cancelAnimationFrame(request);
      request = 0;
    }
  };

  /** A press or a tap drops a ring where it lands. */
  const ring = (clientX: number, clientY: number, lift: number) => {
    const pageX = clientX + scrollLeft, pageY = clientY + scrollTop;
    if (!request || !within(pageX, pageY)) return;
    const place = locate(pageX, pageY, lift);
    drop(field, place.x, place.y, 1.1);
  };

  // The pointer is followed on the window, so the canvas takes no events and the page's buttons, links and
  // text work as ever. A finger makes no hill: it drops a ring when it taps, and scrolls the page as ever.
  addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointing = true;
    pointX = event.clientX;
    pointY = event.clientY;
  }, hold);
  addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') { if (event.button === 0) ring(event.clientX, event.clientY, pointing ? 0.72 * hill : 0.3); return; }
    tap = event.pointerId;
    tapX = event.clientX;
    tapY = event.clientY;
  }, hold);
  addEventListener('pointerup', event => {
    if (event.pointerId === tap && Math.hypot(event.clientX - tapX, event.clientY - tapY) < 10) ring(event.clientX, event.clientY, 0.3);
    tap = -1;
  }, hold);
  // The browser cancels a touch that turned into a scroll.
  addEventListener('pointercancel', () => { tap = -1; }, hold);
  document.documentElement.addEventListener('pointerleave', () => { pointing = false; }, hold);
  addEventListener('blur', () => { pointing = false; }, hold);
  addEventListener('scroll', () => { scrollLeft = scrollX; scrollTop = scrollY; }, hold);
  // A zoom or another screen changes the pixels without changing any element's size.
  addEventListener('resize', remeasure, hold);
  document.addEventListener('visibilitychange', pace, hold);
  reduced.addEventListener('change', () => {
    pointing = false;
    pace();
    if (reduced.matches && program && !lost) still();
  }, hold);
  canvas.addEventListener('webglcontextlost', event => {
    // The page is as it was without the field until the context is back.
    event.preventDefault();
    lost = true;
    live = false;
    delete canvas.dataset.live;
    pace();
  }, { signal: listening.signal });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = !setup();
    measure(true);
    pace();
  }, hold);

  if (!setup()) program = null;
  measure();
  // The hero, the page around the canvas, and the text's parts, which can widen without the hero growing.
  const resized = new ResizeObserver(remeasure);
  for (const part of [hero, canvas.offsetParent, ...hero.children]) if (part && part !== canvas) resized.observe(part);
  const watched = new IntersectionObserver(entries => {
    seen = entries[entries.length - 1]!.isIntersecting;
    pace();
  });
  watched.observe(canvas);

  return () => {
    listening.abort();
    resized.disconnect();
    watched.disconnect();
    cancelAnimationFrame(due);
    cancelAnimationFrame(request);
    request = 0;
    delete canvas.dataset.live;
    gl.deleteProgram(program);
    gl.deleteTexture(texture);
    gl.deleteBuffer(corners);
  };
}
