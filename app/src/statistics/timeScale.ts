// The timeline's time across its width: as it passed, from a start to an end, or with its idle time
// folded, each stretch of time when anything worked as wide as its time and each idle gap between them
// a narrow break, so a work item started, left for days and taken up again still shows its work. Pure,
// so it is unit-tested.
import { roughDuration, timelineTicks } from '../plan/sessions';

/** Where a time falls across the chart (0 to 1), its marks, and the breaks where idle time is folded (as places across it). */
export interface TimeScale { x(at: number): number; ticks: { at: number; label: string }[]; breaks: number[] }

/** Time as it passed, from `start` to `end`. */
export function linearScale(start: number, end: number): TimeScale {
  const span = Math.max(1, end - start);
  return { x: at => (at - start) / span, ticks: timelineTicks(start, end), breaks: [] };
}

const hour = 3_600_000;
/** Idle time shorter than this stays as it passed. */
export const foldOver = 3 * hour;
/** A break after idle time this long marks the work after it with its day and how long the break was. */
const markOver = 12 * hour;
/** Each break's width, as a share of the chart. */
const breakWidth = 0.025;
/** Room kept around each stretch of work, so its edges do not touch a break. */
const pad = 15 * 60_000;

/** The times anything worked, and `end` (where the chart ends), each with a little room around it (none past `end`), idle gaps shorter than `foldOver` joined, in order. */
export function workSpans(stretches: readonly (readonly [number, number])[], end: number): { from: number; to: number }[] {
  const spans: { from: number; to: number }[] = [];
  // The end is a moment of its own: shortly after the work it joins it, long after it stands after a break.
  for (const [start, stop] of [...stretches, [end, end] as const].sort((one, other) => one[0] - other[0])) {
    const from = start - pad, to = Math.min(stop + pad, end), last = spans.at(-1);
    if (last && from <= last.to + foldOver) last.to = Math.max(last.to, to);
    else spans.push({ from, to });
  }
  return spans;
}

/**
 * Time with its idle time folded: the spans of work (`workSpans`) side by side, each as wide as its
 * time, a break between each two. Marked: the first span's day, and the day of each span after a
 * break of `markOver` or more, with how long the break was ("Nov 30 · 9 days later").
 */
export function foldedScale(stretches: readonly (readonly [number, number])[], end: number, day: (at: number) => string): TimeScale {
  const spans = workSpans(stretches, end);
  const room = 1 - breakWidth * (spans.length - 1);
  const total = Math.max(1, spans.reduce((sum, span) => sum + Math.max(1, span.to - span.from), 0));
  const starts: number[] = [];
  let at = 0;
  for (const span of spans) { starts.push(at); at += Math.max(1, span.to - span.from) / total * room + breakWidth; }
  const x = (time: number) => {
    const index = spans.findIndex(span => time <= span.to);
    const i = index < 0 ? spans.length - 1 : index, span = spans[i];
    return starts[i] + Math.max(0, Math.min(time, span.to) - span.from) / total * room;
  };
  const ticks = spans.flatMap((span, i) => {
    // Named by the day its work starts, not the room before it.
    const started = span.from + pad;
    if (i === 0) return [{ at: span.from, label: day(started) }];
    const idle = span.from - spans[i - 1].to;
    return idle >= markOver ? [{ at: span.from, label: day(started) + ' · ' + roughDuration(idle) + ' later' }] : [];
  });
  return { x, ticks, breaks: starts.slice(1).map(start => start - breakWidth / 2) };
}
