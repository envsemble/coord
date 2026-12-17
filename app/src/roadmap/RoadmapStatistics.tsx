// What a roadmap's work cost, beside it: the tokens used each day as an area that runs down the
// roadmap's own time line, its baseline against the roadmap and the busier days reaching out to the
// left, in bands by model, each a wash of its model's colour (the most used against the baseline). Pointing
// at it names the day there.
//
// The days come from the host's statistics of the project, by day, from its first report. The chart
// is drawn once on the time line at 100% and follows the camera as the roadmap's dates do (the canvas
// calls `paint` each frame): it moves and stretches down with the roadmap, never across.
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { compactNumber, duration, shortDate } from '../ui/format';
import { ModelName } from '../ui/ModelName';
import { ModelSwatch } from '../ui/statistics';
import type { ProjectStatistics } from '../types';
import { timeY, yTime, type Roadmap } from './roadmap';
import type { Camera } from './camera';
import type { StatisticsReader } from '../statistics/RoadmapSideStatistics';

/** A day of the project's statistics. */
export interface Day { start: number; end: number; tokens: number; agentMs: number; models: { model: string | null; tokens: number }[] }
/** What the chart draws with, from the canvas: the camera each frame. */
export interface RoadmapChart { paint(camera: Camera): void }

const day = 86_400_000;
const iso = (time: number) => new Date(time).toISOString();

/** The days of the projects the host's statistics are of (`reader`), read again when their records change; null until read. */
export function useDays(reader: StatisticsReader, revision: unknown): Day[] | null {
  const [days, setDays] = useState<{ key: string; days: Day[] } | null>(null);
  const { key, read } = reader;
  useEffect(() => {
    let current = true;
    read(null, null, 'day').then((statistics: ProjectStatistics) => {
      if (!current) return;
      setDays({ key, days: statistics.buckets.map((bucket, index, all) => {
        const start = Date.parse(bucket.start);
        return {
          start, end: index + 1 < all.length ? Date.parse(all[index + 1].start) : Math.max(start + day, Date.parse(statistics.to)),
          tokens: bucket.tokens ?? 0, agentMs: bucket.agents.reduce((total, entry) => total + entry.agentMs, 0), models: bucket.models ?? [],
        };
      }) });
    }, () => { if (current) setDays({ key, days: [] }); });
    return () => { current = false; };
  }, [key, revision]);
  return days?.key === key ? days.days : null;
}

/** A smooth path through points down the page (x as a function of y), which never overshoots between them (monotone, as d3's curveMonotoneY). */
function smooth(points: { x: number; y: number }[]): string {
  if (points.length < 2) return '';
  const slopes = points.slice(0, -1).map((point, index) => { const next = points[index + 1]; return next.y > point.y ? (next.x - point.x) / (next.y - point.y) : 0; });
  const tangents = points.map((_, index) => {
    if (index === 0) return slopes[0];
    if (index === points.length - 1) return slopes[index - 1];
    const before = slopes[index - 1], after = slopes[index];
    if (before * after <= 0) return 0;
    const a = points[index].y - points[index - 1].y, b = points[index + 1].y - points[index].y;
    return 3 * (a + b) / ((2 * b + a) / before + (b + 2 * a) / after);
  });
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index + 1 < points.length; index++) {
    const from = points[index], to = points[index + 1], third = (to.y - from.y) / 3;
    path += ` C ${from.x + tangents[index] * third} ${from.y + third} ${to.x - tangents[index + 1] * third} ${to.y - third} ${to.x} ${to.y}`;
  }
  return path;
}

/** The chart. `inset` is where the time line starts on the roadmap (its world's inset); `now` ends the days. */
export function RoadmapStatistics({ map, inset, days, now, colour, ref }: { map: Roadmap; inset: number; days: Day[] | null; now: number; colour: (model: string | null) => string; ref: Ref<RoadmapChart> }) {
  const column = useRef<HTMLDivElement>(null), plot = useRef<SVGGElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = column.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // The camera as last painted, for pointing at a day.
  const camera = useRef<Camera | null>(null);
  useImperativeHandle(ref, () => ({
    paint(next) {
      camera.current = next;
      plot.current?.setAttribute('transform', `translate(0 ${next.y}) scale(1 ${next.scale})`);
    },
  }), []);

  // The bands at 100%: each day's tokens held across its stretch of the time line, which the roadmap
  // draws taller where much work started, and eased into the next day's over a few pixels at its
  // edges; nothing before the first day or after today. A model's band runs from the models below it
  // (used more in all) to its own edge.
  const pad = 12, ease = 8;
  const bands = useMemo(() => {
    // The busiest day reaches the chart's edge; pointing at a day gives its figures.
    const shown = (days ?? []).filter(item => item.start < now);
    if (!shown.length || !width) return [];
    const top = Math.max(1, ...shown.map(item => item.tokens));
    const totals = new Map<string | null, number>();
    for (const item of shown) for (const entry of item.models) totals.set(entry.model, (totals.get(entry.model) ?? 0) + entry.tokens);
    const models = [...totals.keys()].sort((a, b) => (a === null ? 1 : 0) - (b === null ? 1 : 0) || totals.get(b)! - totals.get(a)!);
    const room = Math.max(1, width - 2 * pad);
    const x = (tokens: number) => width - pad - tokens / top * room;
    const at = (time: number) => inset + timeY(map, time);
    // Each day's stretch, held flat but for its eased edges; days the roadmap stretched may end up out of order by a hair: the path goes down.
    const ys = shown.map(item => { const from = at(item.start), to = Math.max(from, at(Math.min(item.end, now))), edge = Math.min(ease, (to - from) / 5); return [from + edge, to - edge]; });
    let last = -Infinity;
    for (const pair of ys) for (let index = 0; index < 2; index++) last = pair[index] = Math.max(pair[index], last);
    const start = at(shown[0].start), end = Math.max(last, at(Math.min(shown.at(-1)!.end, now)));
    const edge = (count: number) => {
      const below = new Set(models.slice(0, count));
      const points = [{ x: x(0), y: start }, ...shown.flatMap((item, index) => {
        const tokens = item.models.reduce((sum, entry) => sum + (below.has(entry.model) ? entry.tokens : 0), 0);
        return ys[index].map(y => ({ x: x(tokens), y }));
      }), { x: x(0), y: end }];
      return smooth(points);
    };
    // Painted from the outermost in, each filled to the baseline, so the next covers all but its own band;
    // the outermost's edge, the day's whole tokens, is the chart's one line.
    const bands = models.map((model, index) => {
      const line = edge(index + 1);
      return { model, line, area: line + ` L ${x(0)} ${end} L ${x(0)} ${start} Z` };
    }).reverse();
    return bands;
  }, [days, map, inset, width, now]);

  // Pointing at the chart: the day there, with its tokens and agent time.
  const [pointed, setPointed] = useState<{ y: number; day: Day } | null>(null);
  const point = (clientY: number) => {
    const element = column.current, shown = camera.current;
    if (!element || !shown || !days) return;
    const y = clientY - element.getBoundingClientRect().top, time = yTime(map, (y - shown.y) / shown.scale - inset);
    const found = days.find(item => item.start <= time && time < item.end) ?? null;
    setPointed(found && time <= now ? { y, day: found } : null);
  };

  return <div ref={column} className="roadmap-chart" onPointerMove={event => point(event.clientY)} onPointerLeave={() => setPointed(null)}>
    <svg className="roadmap-chart-plot" width={width} height="100%" aria-hidden="true">
      <line className="roadmap-chart-baseline" x1={width - pad} x2={width - pad} y1="0" y2="100%" />
      <g ref={plot}>
        {bands.map(band => <path key={band.model ?? ''} className="roadmap-chart-area" d={band.area} style={{ color: colour(band.model) }} />)}
        {bands.length > 0 && <path className="roadmap-chart-line" d={bands[0].line} />}
      </g>
    </svg>
    {pointed && <>
      <div className="roadmap-chart-crosshair" style={{ insetBlockStart: pointed.y }} aria-hidden="true" />
      <div className="roadmap-chart-tip" style={{ insetBlockStart: pointed.y }} aria-hidden="true">
        <strong>{shortDate(iso(pointed.day.start))}</strong>
        {pointed.day.tokens || pointed.day.agentMs ? <>
          <span>{compactNumber(pointed.day.tokens)} <span className="muted">tokens</span></span>
          {/* Each model that worked; one alone needs no figure of its own: the day's says it. */}
          {pointed.day.models.map(entry => <span key={entry.model ?? ''} className="roadmap-chart-tip-model">
            <ModelSwatch colour={colour(entry.model)} /><ModelName model={entry.model} plain />{pointed.day.models.length > 1 && <span className="muted">{compactNumber(entry.tokens)}</span>}
          </span>)}
          <span>{duration(pointed.day.agentMs)} <span className="muted">agent time</span></span>
        </> : <span className="muted">No agent worked</span>}
      </div>
    </>}
  </div>;
}
