// The hero's field, as numbers: a square grid of columns whose heights move as water does. Two kinds
// of wave cross it, each lighting the columns its crest lifts. What drops into it (an agent's step, a
// press) leaps up and sends a ring out: work, in green. The visitor's pointer draws the columns under
// it up into a hill that follows it and falls back when it leaves: their turn, in amber. Both settle
// by themselves. heroField.ts draws it; nothing here touches the page.

/** Cells along a side of the grid: enough for a window 5000 pixels wide at the largest cell. */
export const fieldSize = 128;
/** The tallest a column gets, in cells. The shader looks no higher. */
export const maxHeight = 4;
/** Steps in a second: twice a common screen's frames, so a faster screen still sees each one move. */
export const stepsPerSecond = 120;
/** A column's height at rest, in cells: the lowest, and how much taller the tallest stands, since the plain is cubes and not a sheet. */
const rest = 0.3, uneven = 0.36;

/** How fast a wave travels (its speed squared, in cells a step; under 0.5, or it tears), how hard a column is pulled back to rest, and what each step keeps of its speed. */
const wave = 0.016, spring = 0.0006, kept = 0.995;
/** The hill under the pointer: its height and its radius in cells, how hard it draws the columns up, and how much of their speed it takes, so it rises as a damped spring does. */
export const hill = 2.7;
const reach = 1.7, draw = 0.03, drag = 0.1;

export interface Field {
  /** How far each column stands over its rest in the ripples of what dropped in, and how fast that moves. */
  ripple: Float32Array;
  rippleSpeed: Float32Array;
  /** The same for what the pointer raised: its hill, and the waves that leaves. */
  raised: Float32Array;
  raisedSpeed: Float32Array;
  /** How much taller than the lowest each column stands at rest. */
  ground: Float32Array;
  /** How many columns along each edge of the grid are left alone: the page shows only its middle, and the rest stays at rest, unseen. */
  inset: number;
  /** The swell's sines for this frame, a row and a column at a time. */
  swell: Float32Array;
  /** What the shader reads, a pixel a column: its height in the first and last bytes (the last the finer), then how lit it is as work and as the visitor's turn. */
  pixels: Uint8Array;
}

export function createField(): Field {
  const cells = fieldSize * fieldSize;
  // Most columns stand near the lowest and a few well over it, the same ones on every visit.
  const ground = Float32Array.from({ length: cells }, (_, cell) => {
    let mixed = Math.imul(cell + 1, 0x9e3779b1);
    mixed = Math.imul(mixed ^ mixed >>> 15, 0x2c1b3c6d);
    mixed = Math.imul(mixed ^ mixed >>> 12, 0x297a2d39);
    return uneven * ((mixed ^ mixed >>> 15) >>> 0) ** 3 / 2 ** 96;
  });
  return { ripple: new Float32Array(cells), rippleSpeed: new Float32Array(cells), raised: new Float32Array(cells), raisedSpeed: new Float32Array(cells), ground, inset: 0, swell: new Float32Array(fieldSize * 8), pixels: new Uint8Array(cells * 4) };
}

/** Columns within reach of a place, each with its closeness to it: 1 at the place, falling off as a bell `radius` wide. */
function around(field: Field, x: number, y: number, radius: number, each: (cell: number, near: number) => void) {
  const span = Math.ceil(radius * 3), first = field.inset + 1, last = fieldSize - field.inset - 2;
  const left = Math.max(first, Math.floor(x) - span), right = Math.min(last, Math.floor(x) + span);
  const top = Math.max(first, Math.floor(y) - span), bottom = Math.min(last, Math.floor(y) + span);
  for (let row = top; row <= bottom; row++) for (let column = left; column <= right; column++) {
    const dx = column + 0.5 - x, dy = row + 0.5 - y;
    each(row * fieldSize + column, Math.exp(-(dx * dx + dy * dy) / (2 * radius * radius)));
  }
}

/**
 * Something drops into the field at a place (in cells): the columns there leap up and those around them
 * sink by as much, as water has nowhere else to come from. So a ring leaves, and no swell stays behind it.
 */
export function drop(field: Field, x: number, y: number, force = 1) {
  around(field, x, y, 1.5, (cell, near) => { field.rippleSpeed[cell]! += 0.42 * force * near * (1 + Math.log(near)); });
}

/** A layer of waves one step later. */
function flow(height: Float32Array, speed: Float32Array, inset: number) {
  const size = fieldSize, first = inset + 1, last = size - inset - 1;
  for (let row = first; row < last; row++) for (let cell = row * size + first, end = row * size + last; cell < end; cell++) {
    const level = height[cell]!, above = cell - size, below = cell + size;
    // The neighbours at the corners count too, a quarter as much, so a ring is round and not a diamond.
    const pull = (4 * (height[cell - 1]! + height[cell + 1]! + height[above]! + height[below]!) + height[above - 1]! + height[above + 1]! + height[below - 1]! + height[below + 1]! - 20 * level) / 6;
    speed[cell] = (speed[cell]! + wave * pull - spring * level) * kept;
  }
  for (let row = first; row < last; row++) for (let cell = row * size + first, end = row * size + last; cell < end; cell++) height[cell]! += speed[cell]!;
}

/**
 * The field one step later. `pointer` is where the visitor points (in cells), or null: the columns
 * under it are drawn up into a hill that follows it.
 */
export function step(field: Field, pointer: { x: number; y: number } | null) {
  const { raised, raisedSpeed } = field;
  if (pointer) around(field, pointer.x, pointer.y, reach, (cell, near) => {
    raisedSpeed[cell] = (raisedSpeed[cell]! + (hill * near - raised[cell]!) * draw * near) * (1 - drag * near);
  });
  flow(field.ripple, field.rippleSpeed, field.inset);
  flow(raised, raisedSpeed, field.inset);
}

/**
 * Write the field for the shader, and return its tallest column's height. A column is lit by how far a
 * crest lifts it, a faint one not at all. `time` (seconds) moves a slow swell under it all, so it is
 * never quite still.
 */
export function paint(field: Field, time: number) {
  const { ripple, raised, raisedSpeed, ground, swell, pixels, inset } = field, size = fieldSize;
  // The swell is two waves crossing, sin(column + row + time) * sin(row - column - time). A sine of a sum
  // is made of its parts' sines and cosines, so those are worked out for each row and column, not each cell.
  for (let index = inset; index < size - inset; index++) {
    const along = index * 0.31 + time * 0.5, down = index * 0.17, back = index * 0.23 - time * 0.37, over = index * 0.11;
    swell[index] = Math.sin(along);
    swell[size + index] = Math.cos(along);
    swell[2 * size + index] = Math.sin(over);
    swell[3 * size + index] = Math.cos(over);
    swell[4 * size + index] = Math.sin(down);
    swell[5 * size + index] = Math.cos(down);
    swell[6 * size + index] = Math.sin(back);
    swell[7 * size + index] = Math.cos(back);
  }
  let tallest = 0;
  for (let row = inset; row < size - inset; row++) for (let column = inset, cell = row * size + inset; column < size - inset; column++, cell++) {
    const swollen = 0.15 * (swell[column]! * swell[5 * size + row]! + swell[size + column]! * swell[4 * size + row]!) * (swell[6 * size + row]! * swell[3 * size + column]! - swell[7 * size + row]! * swell[2 * size + column]!);
    const level = Math.min(maxHeight - 0.05, Math.max(0.04, rest + ground[cell]! + swollen + ripple[cell]! + raised[cell]!));
    if (level > tallest) tallest = level;
    const fine = Math.round(level / maxHeight * 65535);
    pixels[cell * 4] = fine >> 8;
    pixels[cell * 4 + 1] = Math.min(255, Math.max(0, ripple[cell]! * 2.8 - 0.08) * 255);
    // The hill is lit by its height, and what it leaves behind as it moves on or falls by how fast it still moves.
    pixels[cell * 4 + 2] = Math.min(255, Math.max(0, raised[cell]! * 1.1 - 0.1, Math.abs(raisedSpeed[cell]!) * 22 - 0.08) * 255);
    pixels[cell * 4 + 3] = fine & 255;
  }
  return tallest;
}
