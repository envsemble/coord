// A project's roadmap, a page of its own beside its statistics: all its work in the order it
// happened, top to bottom, the oldest at the top, then today, then the work not started yet. The work
// goes down in lanes side by side. Each work item is a node (plan/WorkNode), joined by quiet lines that run between the lanes, never under a node: a work
// item's parts in their order (the heavier line), and each handoff to the work that continues it
// (dashed). The other end of a handoff in another project is a node with its project's avatar in place
// of the status icon and its work's name, quiet. Closed work is quieter than open; nothing pulses here (the hub and the plan page point at
// what waits on the person); work new since the user's last visit of the roadmap is marked New, until
// they leave it.
//
// It stands on a canvas that fills the window below the header, edge to edge, as a diagram does: the
// page's own fill with the diagram canvas' dots, no frame and no table. Time is told quietly at the
// side: the months' names and the weeks' dates beside where they start, and one line across the lanes
// for today. It pans and zooms as a diagram does, up and down only (useRoadmapCamera), with the
// diagram viewer's zoom control in its bottom corner, and opens at its newest end; zoomed out past
// reading (farZoom), its work is drawn as blocks, toned by state, still links. Its nodes are a list
// in time order, each a link that says what it is and what it is joined to, and one stop for Tab:
// the arrow keys move up and down a lane and between lanes. The layout is roadmap.ts's, the lines
// routes.ts's, the camera's limits camera.ts's.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { Card, Link } from '@envsemble/envui';
import { ZoomControl } from '@envsemble/coord-diagrams/react';
import '@envsemble/coord-diagrams/embedded.css';
import { neighbour, roadmap, roadmapOf, workKey, yTime, type Roadmap, type RoadmapEdge, type RoadmapMove, type RoadmapNode, type RoadmapSource } from './roadmap';
import { pathOf, routes, type Box } from './routes';
import { padding, type Camera } from './camera';
import { useRoadmapCamera, type RoadmapCamera } from './useRoadmapCamera';
import { nodeFacts } from '../plan/parts';
import { MissingNode, WorkNode } from '../plan/WorkNode';
import { statuses } from '../plan/status';
import { SeenMark, StatusIcon } from '../ui/badges';
import { Hint } from '../ui/Hint';
import { roadmapNew, workSubject } from '../seen/marks';
import { rememberSeen, useSeenRecord } from '../seen/seenStore';
import type { SeenRecord } from '../../shared/seen';
import { EmptyState } from '../ui/EmptyState';
import { Loading } from '../ui/Loading';
import { RoadmapIcon } from '../ui/icons';
import { Page } from '../ui/Page';
import { ProjectAvatar } from '../projects/ProjectMenu';
import { shortDate, workNumber } from '../ui/format';
import { workTarget } from '../navigation/targets';
import { RoadmapSideStatistics, type ShownTime, type StatisticsReader } from '../statistics/RoadmapSideStatistics';
import { RoadmapStatistics, useDays, type RoadmapChart } from './RoadmapStatistics';
import { modelPalette } from '../ui/modelColours';
import { useWindow, type OpenOptions } from '../window/windowContext';
import { api } from '../api';
import type { Place, Project, Snapshot, Target } from '../types';

/**
 * The canvas' measures in rem: a day of the time line where time runs evenly, a node's width and
 * height (a title of up to two lines, then its facts), the least gap between two nodes in a lane (a
 * line turns into a node in it), the least length of a week (room for its date), the channel between
 * two lanes (where lines run), the room at the left for the dates, the inset around the nodes, and the
 * line a date at the side takes (coord.css's --roadmap-date-line).
 */
const measures = { day: 2, node: 14, height: 4.375, gap: 1.75, week: 1.5, channel: 2, gutter: 7, inset: 1.5, date: 1.25 };
type Metrics = Record<keyof typeof measures, number> & { pitch: number };
/** The lanes the roadmap fills at most: past as many as the window's width holds at 100%, it grows down, along time, instead. */
const laneLimits = { least: 2, most: 6 };

/** The root's font size and the window's width in pixels, followed as they change (a zoom of the window changes both). */
function useViewport(): { rem: number; width: number } {
  const read = () => ({ rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, width: window.innerWidth });
  const [viewport, setViewport] = useState(read);
  useEffect(() => {
    const follow = () => setViewport(previous => { const next = read(); return next.rem === previous.rem && next.width === previous.width ? previous : next; });
    window.addEventListener('resize', follow);
    return () => window.removeEventListener('resize', follow);
  }, []);
  return viewport;
}

/**
 * How wide the statistics at the left are, a share of the window within bounds, and the chart of the
 * tokens at least. The roadmap takes the room its lanes need, two at least: the statistics give way
 * to it, down to their least.
 */
const chartWidth = (rem: number) => 14 * rem;
const statisticsWidth = (width: number, m: Metrics, rem: number) => Math.max(21 * rem, Math.min(34 * rem, width * 0.34, width - chartWidth(rem) - canvasWidth(laneLimits.least, m)));

/** How wide a canvas of so many lanes is, the dates beside them. */
const canvasWidth = (lanes: number, m: Metrics) => m.gutter + 2 * m.inset + lanes * m.pitch - m.channel + 2 * padding;
/** The lanes a canvas this wide holds at 100%, the dates beside them. */
const lanesFor = (width: number, m: Metrics) => Math.min(laneLimits.most, Math.max(laneLimits.least, Math.floor((width - 2 * padding - m.gutter - 2 * m.inset + m.channel) / m.pitch)));

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
const monthYear = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const iso = (time: number) => new Date(time).toISOString();

/** A node's box on the roadmap at 100%: its lane across, its time down. */
const boxOf = (node: RoadmapNode, m: Metrics): Box => {
  const left = m.gutter + m.inset + node.lane * m.pitch, top = m.inset + node.y;
  return { left, top, right: left + m.node, bottom: top + m.height, center: left + m.node / 2 };
};

/** When a node's work happened, as its label says it. */
function when(node: RoadmapNode): string {
  if (node.later) return 'not started yet';
  if (node.start === null) return '';
  const start = shortDate(iso(node.start)), end = shortDate(iso(node.end ?? node.start));
  return start === end ? 'worked on ' + start : 'worked on from ' + start + ' to ' + end;
}

/** How a node is named in another's label: its number, and its project when it is another's. */
const nameOf = (node: RoadmapNode) => (node.link && node.kind === 'elsewhere' ? node.link.projectName + ' ' : '') + workNumber(node.workId);

/**
 * What a node's link says: its number, title, status and steps, when it was worked on, what it is
 * joined to (`into` and `out`, its edges in and out), and whether it is new since the last visit.
 */
function labelOf(node: RoadmapNode, into: readonly RoadmapEdge[], out: readonly RoadmapEdge[], byKey: Map<string, RoadmapNode>, fresh: boolean): string {
  const joined = [
    ...into.map(edge => (edge.kind === 'part' ? 'after part ' : 'continues ') + nameOf(byKey.get(edge.from)!)),
    ...out.map(edge => (edge.kind === 'part' ? 'before part ' : 'continued in ') + nameOf(byKey.get(edge.to)!)),
  ];
  if (node.kind === 'elsewhere') return [nameOf(node) + ' ' + (node.link!.title ?? '') + ', in another project', ...joined].join('; ');
  if (node.kind === 'missing') return [workNumber(node.workId) + ', a part not in this project', ...joined].join('; ');
  const work = node.work!, facts = nodeFacts(work);
  const steps = facts.counts ? ', ' + facts.counts.done + ' of ' + facts.counts.total + ' steps done' : '';
  return [workNumber(work.id) + ' ' + work.title + ': ' + facts.status.label + steps, when(node), ...joined, fresh && 'new since your last visit'].filter(Boolean).join('; ');
}

/** The other end of a handoff in another project: its project's avatar and its work's name, quiet; it opens there when Coord has that work. Zoomed out (`far`), pointing at it names it. */
function ElsewhereNode({ node, label, tabIndex, far, onOpen }: { node: RoadmapNode; label: string; tabIndex: number; far: boolean; onOpen: (() => void) | null }) {
  const link = node.link!;
  const ended = link.state === 'closed' && link.outcome ? statuses[link.outcome].label : null;
  const title = <Hint content={far ? label : link.title} rest cut={!far}><span className="work-node-title-text">{link.title ?? workNumber(link.workId)}</span></Hint>;
  const head = <span className="work-node-head">
    {link.projectId ? <ProjectAvatar project={{ id: link.projectId, name: link.projectName }} /> : <StatusIcon status={statuses.unknown} decorative />}
    {onOpen ? <Link href="#" underline={false} data-row-target draggable={false} className="work-node-title" aria-label={label} tabIndex={tabIndex}
      onClick={(event: MouseEvent) => { event.preventDefault(); onOpen(); }}>{title}</Link>
      : <span className="work-node-title" aria-hidden="true">{title}</span>}
  </span>;
  const facts = <span className="work-node-facts" aria-hidden="true">{link.projectName} {workNumber(link.workId)}{ended && ' · ' + ended}</span>;
  return onOpen ? <Card interactive padding={0} className="work-node work-node-elsewhere" data-quiet={node.closed ? '' : undefined}>{head}{facts}</Card>
    : <div className="work-node work-node-elsewhere" tabIndex={tabIndex} aria-label={label}>{head}{facts}</div>;
}

/** The arrowheads the lines end in: a handoff's, a part's, and a line brought forward's (coloured by coord.css). */
function Arrowheads() {
  return <defs>
    {(['handoff', 'part', 'lit'] as const).map(look =>
      <marker key={look} id={'roadmap-arrow-' + look} data-look={look} viewBox="0 0 6 8" refX="6" refY="4" markerWidth="6" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
        <path d="M 0 0 L 6 4 L 0 8 Z" />
      </marker>)}
  </defs>;
}

/**
 * A node on the canvas, at its place: drawn again only when it or how it stands changes (pointed at,
 * zoomed out), so pointing at one of many draws two.
 */
const RoadmapItem = memo(function RoadmapItem({ node, m, label, tabIndex, lit, far, isNew, project, open }: {
  node: RoadmapNode; m: Metrics; label: string; tabIndex: number; lit: boolean;
  /** Drawn as a block: zoomed out, or far from the view. */
  far: boolean; isNew: boolean;
  /** Its project's name, on a roadmap of several projects. */
  project: string | null;
  open(target: Target, options: OpenOptions): void;
}) {
  const box = boxOf(node, m);
  let content: ReactNode;
  if (node.kind === 'work' && far) {
    // Zoomed out, a work item is a block toned by its state, still a link: as light as a node can be, for roadmaps of thousands.
    const work = node.work!;
    content = <Hint content={workNumber(work.id) + ' ' + work.title + ' · ' + nodeFacts(work).status.label} rest>
      <Link href="#" underline={false} data-row-target draggable={false} className="roadmap-block" data-quiet={node.closed ? '' : undefined} aria-label={label} tabIndex={tabIndex}
        onClick={(event: MouseEvent) => { event.preventDefault(); open(workTarget(work.id), { projectId: node.projectId! }); }} />
    </Hint>;
  } else if (node.kind === 'work') {
    const work = node.work!, facts = nodeFacts(work);
    content = <WorkNode reference={workNumber(work.id)} title={work.title} status={facts.status} counts={facts.counts} planning={facts.planning} quiet={node.closed}
      mark={isNew ? <SeenMark mark="new" /> : project !== null && <ProjectAvatar project={{ id: node.projectId!, name: project }} />}
      label={label} tabIndex={tabIndex} onOpen={() => open(workTarget(work.id), { projectId: node.projectId! })} />;
  } else if (node.kind === 'elsewhere') {
    const link = node.link!;
    content = <ElsewhereNode node={node} label={label} tabIndex={tabIndex} far={far} onOpen={link.projectId && link.title !== null ? () => open(workTarget(link.workId), { projectId: link.projectId! }) : null} />;
  } else {
    content = <MissingNode workId={node.workId} label={label} tabIndex={tabIndex} />;
  }
  const tone = node.kind === 'work' ? nodeFacts(node.work!).status.tone : undefined;
  return <li data-key={node.key} data-tone={tone} data-lit={lit ? '' : undefined} className="roadmap-node" style={{ insetInlineStart: box.left, insetBlockStart: box.top, inlineSize: m.node, blockSize: m.height }}>{content}</li>;
});

/** A line between two nodes, brought forward with the node pointed at. */
const RoadmapLine = memo(function RoadmapLine({ d, kind, lit }: { d: string; kind: RoadmapEdge['kind']; lit: boolean }) {
  return <path data-kind={kind} data-lit={lit ? '' : undefined} d={d} markerEnd={'url(#roadmap-arrow-' + (lit ? 'lit' : kind) + ')'} />;
});

/** The zoom control, the diagram viewer's own, in the canvas's bottom corner: the zoom level, which opens a menu to zoom in, out, to 100% and to fit. */
function ZoomControls({ camera }: { camera: RoadmapCamera }) {
  return <ZoomControl className="roadmap-zoom" zoomStore={camera.zoom} onZoom={camera.zoomBy} onReset={camera.reset} onFit={camera.fit} />;
}

/** The zoom below which a node is drawn as its block alone: its text too small to read, the roadmap's shape and its dates still readable. */
const farZoom = 60;
/** Whether the camera is zoomed out past farZoom. */
function useFar(camera: RoadmapCamera) {
  return useSyncExternalStore(camera.zoom.subscribe, () => camera.zoom.getSnapshot() < farZoom);
}

/** A date at the side: a month's name, a week's, today's, or where the work not started begins; the higher its rank, the likelier it shows where they crowd. */
interface Mark { key: string; kind: 'month' | 'week' | 'today' | 'later'; y: number; label: string; rank: number }

/** The dates at the side of the roadmap, at 100%, most important first. */
function marksOf(map: Roadmap, m: Metrics): Mark[] {
  let year: number | null = null;
  // The time line starts on a Monday: the month that Monday is in is named only where its days on the
  // roadmap make a week; else the next month's name and that Monday's date say it.
  const stub = (month: Roadmap['months'][number]) => new Date(month.at).getDate() !== 1 && map.months.some(other => other.at > month.at && other.at - month.at < 7 * 86_400_000);
  const marks: Mark[] = map.months.filter(month => !stub(month)).map(month => {
    const date = new Date(month.at), named = date.getFullYear() !== year;
    year = date.getFullYear();
    return { key: 'month:' + month.at, kind: 'month', y: m.inset + month.y, label: (named ? monthYear : monthName).format(date), rank: 2 };
  });
  marks.push({ key: 'today', kind: 'today', y: m.inset + map.today, label: 'Today', rank: 3 });
  if (map.later !== null) marks.push({ key: 'later', kind: 'later', y: m.inset + map.later, label: 'Not started', rank: 4 });
  // A week's date beside its start, except near today's line (within a date's line of it: Today says it).
  for (const week of map.weeks) if (Math.abs(week.y - map.today) >= m.date) marks.push({ key: 'week:' + week.at, kind: 'week', y: m.inset + week.y, label: shortDate(iso(week.at)), rank: 1 });
  return marks.sort((a, b) => b.rank - a.rank || a.y - b.y);
}

/**
 * The canvas: the dots, the roadmap (its lines, then its nodes as a list in time order), the dates at
 * the side and the zoom controls. It draws again only when what it is given changes, not as the
 * statistics beside it follow the time it shows.
 */
const RoadmapCanvas = memo(function RoadmapCanvas({ map, m, label, names, open, openKey, fresh, beside, besideWidth = 0, onCamera, onLit, marked = null }: {
  map: Roadmap; m: Metrics; openKey: string; fresh: ReadonlySet<string>;
  /** What its list of nodes is called. */
  label: string;
  /** On a roadmap of several projects, their names by their IDs: each node shows its project's avatar. */
  names?: ReadonlyMap<string, string>;
  /** Shows a work item, of the project given. */
  open(target: Target, options: OpenOptions): void;
  /**
   * What stands at the canvas' left, from its top to its bottom, and how wide: the wheel and a drag over
   * it move the roadmap too. It keeps its width as the roadmap zooms, and stays against it.
   */
  beside?: ReactNode; besideWidth?: number;
  /** Called with the key of the work item's node pointed at (else the one the keyboard is on), or null. */
  onLit?(key: string | null): void;
  /** A work item's node's key, pointed at elsewhere (its row in the statistics): it stands out as if pointed at. */
  marked?: string | null;
  /** Called with the camera each frame it paints, and the canvas' height: what stands beside it follows. */
  onCamera?(camera: Camera, height: number): void;
}) {
  const surface = useRef<HTMLDivElement>(null), canvas = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null), dates = useRef<HTMLDivElement>(null);
  const byKey = useMemo(() => new Map(map.nodes.map(node => [node.key, node])), [map]);
  const width = m.gutter + 2 * m.inset + map.lanes * m.pitch - m.channel, height = 2 * m.inset + map.height;
  const content = useMemo(() => ({ width, height }), [width, height]);
  const lines = useMemo(() => routes(map.nodes, map.edges, node => boxOf(node, m), { left: m.gutter + m.inset, pitch: m.pitch, width: m.node }).map(({ edge, points }) => ({ edge, d: pathOf(points) })), [map, m]);
  // Each node's label, once for the roadmap: from its edges in and out.
  const labels = useMemo(() => {
    const into = new Map<string, RoadmapEdge[]>(), out = new Map<string, RoadmapEdge[]>();
    for (const edge of map.edges) { into.set(edge.to, [...into.get(edge.to) ?? [], edge]); out.set(edge.from, [...out.get(edge.from) ?? [], edge]); }
    return new Map(map.nodes.map(node => {
      const project = names && node.projectId !== null ? names.get(node.projectId) ?? '' : null;
      return [node.key, (project ? project + ' ' : '') + labelOf(node, into.get(node.key) ?? [], out.get(node.key) ?? [], byKey, node.kind === 'work' && fresh.has(node.workId))];
    }));
  }, [map, byKey, fresh, names]);
  // The latest way to open a work item, the same function throughout, so no node draws again for it.
  const opener = useRef(open);
  opener.current = open;
  const openStable = useCallback((target: Target, options: OpenOptions) => opener.current(target, options), []);
  const marks = useMemo(() => marksOf(map, m), [map, m]);
  // One stop for Tab: the node last moved to, else the newest; the arrow keys move from there.
  const [active, setActive] = useState<string | null>(null);
  const stop = active !== null && byKey.has(active) ? active : map.nodes.at(-1)?.key ?? null;
  // The node pointed at, else the one the keyboard is on: its lines stand out and the rest step back, so a long one can be followed.
  const [pointed, setPointed] = useState<string | null>(null);
  const unpoint = useRef<number | null>(null);
  // The part of the roadmap (at 100%) its work is drawn in full: the view and a screen and a half
  // either side, moved on as the view nears its ends; beyond it, as zoomed out, a work item is a block.
  // So a roadmap of thousands draws a few dozen nodes in full.
  const [band, setBand] = useState<{ top: number; bottom: number } | null>(null);
  // The node that had the keyboard's focus: drawn anew in full as it comes into the band, it keeps it.
  const focusKey = useRef<string | null>(null);
  useEffect(() => () => { if (unpoint.current !== null) clearTimeout(unpoint.current); }, []);
  const [focused, setFocused] = useState<string | null>(null);
  const own = pointed ?? focused;
  const markedKey = marked !== null && byKey.get(marked)?.kind === 'work' ? marked : null;
  const lit = own ?? markedKey;
  const keyAt = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key ?? null;

  /**
   * The dates follow the camera each frame without zooming with it, so they stay readable however far
   * out: each beside where it starts, right-aligned to the lanes' left; where two would crowd, the
   * higher rank shows. The month in view, its name scrolled off the top, stays at the top. Today's line
   * runs across the lanes.
   */
  const paintDates = (camera: Camera, left: number) => {
    const layer = dates.current;
    if (!layer) return;
    const line = m.date;
    const edge = left + (m.gutter + m.inset) * camera.scale - m.inset / 2;
    const at = (y: number) => camera.y + y * camera.scale;
    const shown: number[] = [];
    const place = (element: HTMLElement, y: number, centred: boolean, pinned = false) => {
      const top = centred ? y - line / 2 : y;
      // Clear of the others, and, but for the month kept at the top, of the fade at the top.
      const free = (pinned || top >= padding) && shown.every(other => top + line <= other || top >= other + line);
      element.toggleAttribute('data-crowded', !free);
      if (free) shown.push(top);
      element.style.transform = `translate(${edge}px, ${top}px) translateX(-100%)`;
    };
    // The month in view: the last to begin above the top; it stays there until the next one reaches it.
    const months = marks.filter(mark => mark.kind === 'month').sort((a, b) => a.y - b.y);
    const current = months.filter(mark => at(mark.y) < padding).at(-1);
    const pinned = layer.querySelector<HTMLElement>('.roadmap-date-pinned');
    if (pinned) {
      pinned.hidden = !current;
      if (current) {
        const next = months[months.indexOf(current) + 1];
        const label = monthYear.format(Number(current.key.slice('month:'.length)));
        if (pinned.textContent !== label) pinned.textContent = label;
        place(pinned, Math.min(padding, next ? at(next.y) - line : Infinity), false, true);
      }
    }
    for (const element of layer.querySelectorAll<HTMLElement>('.roadmap-date')) {
      const mark = marks.find(item => item.key === element.dataset.key);
      if (mark) place(element, at(mark.y), mark.kind === 'today');
    }
    const today = layer.querySelector<HTMLElement>('.roadmap-today');
    if (today) {
      today.style.transform = `translate(${left + (m.gutter + m.inset) * camera.scale}px, ${at(m.inset + map.today)}px)`;
      today.style.inlineSize = (width - m.gutter - 2 * m.inset) * camera.scale + 'px';
    }
    const view = canvas.current?.clientHeight ?? 0;
    const top = -camera.y / camera.scale, bottom = (view - camera.y) / camera.scale, reach = 1.5 * (bottom - top);
    setBand(band => band && top >= band.top + reach / 3 && bottom <= band.bottom - reach / 3 && band.bottom - band.top <= 8 * (bottom - top) ? band : { top: top - reach, bottom: bottom + reach });
    onCamera?.(camera, view);
  };
  const litWork = own !== null && byKey.get(own)?.kind === 'work' ? own : null;
  useEffect(() => onLit?.(litWork), [litWork, onLit]);
  const camera = useRoadmapCamera({ canvas, surface, world, grid, content, dates: m.gutter, openKey, today: m.inset + map.today, onPaint: paintDates });
  // The dates are drawn by the camera: drawn again when they change.
  useLayoutEffect(() => camera.repaint(), [camera, marks]);
  // A row pointed at in the statistics whose node is out of view: the roadmap moves to show it.
  useEffect(() => {
    const node = markedKey === null ? null : byKey.get(markedKey);
    if (node) { const box = boxOf(node, m); camera.reveal(box.top - m.gap, box.bottom + m.gap); }
  }, [markedKey, byKey, camera, m]);

  const move = (event: KeyboardEvent<HTMLOListElement>) => {
    const moves: Record<string, RoadmapMove> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: 'first', End: 'last' };
    const way = moves[event.key];
    const from = (event.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
    if (!way || !from || event.altKey || event.ctrlKey || event.metaKey) return;
    const to = neighbour(map, from, way);
    event.preventDefault();
    if (to) event.currentTarget.querySelector<HTMLElement>(`[data-key="${CSS.escape(to)}"] :is(a, [tabindex])`)?.focus({ preventScroll: true });
  };
  const far = useFar(camera);
  useLayoutEffect(() => {
    const key = focusKey.current;
    if (key === null || (document.activeElement && document.activeElement !== document.body)) return;
    world.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] :is(a, [tabindex])`)?.focus({ preventScroll: true });
  });
  const full = (node: RoadmapNode) => !far && (node.key === stop || (band !== null && node.y + m.inset + m.height >= band.top && node.y + m.inset <= band.bottom));
  return <div ref={surface} onPointerDown={() => { focusKey.current = null; }} className="roadmap-split">{beside && <div className="roadmap-beside" style={{ inlineSize: besideWidth }}>{beside}</div>}<div ref={canvas} className="roadmap" data-far={far ? '' : undefined} data-lit={lit ? '' : undefined} style={{ inlineSize: width + 2 * padding }}>
    <div ref={grid} className="roadmap-grid" aria-hidden="true" />
    <div ref={world} className="roadmap-world" style={{ inlineSize: width, blockSize: height }}>
      <svg className="roadmap-edges" width={width} height={height} aria-hidden="true" data-lit={lit ? '' : undefined}>
        <Arrowheads />
        {lines.map(({ edge, d }) => <RoadmapLine key={edge.from + '>' + edge.to} d={d} kind={edge.kind} lit={lit !== null && (edge.from === lit || edge.to === lit)} />)}
      </svg>
      {/* A node reached by the keyboard comes wholly into view. */}
      <ol className="roadmap-nodes" aria-label={label} onKeyDown={move}
        onPointerOver={event => {
          // Between two nodes the one left stays pointed a moment: crossing the gap does not light everything again.
          const key = keyAt(event.target);
          if (unpoint.current !== null) clearTimeout(unpoint.current);
          unpoint.current = key === null ? window.setTimeout(() => setPointed(null), 120) : null;
          if (key !== null) setPointed(key);
        }}
        onPointerLeave={() => { if (unpoint.current !== null) clearTimeout(unpoint.current); unpoint.current = null; setPointed(null); }}
        onFocus={event => {
          const item = event.target.closest<HTMLElement>('.roadmap-node');
          const node = item?.dataset.key ? byKey.get(item.dataset.key) : undefined;
          // Wholly in view, its focus ring and a gap around it clear of the canvas' edges.
          if (node) { const box = boxOf(node, m); camera.reveal(box.top - m.gap, box.bottom + m.gap); setActive(node.key); focusKey.current = node.key; }
          setFocused(event.target.matches(':focus-visible') ? keyAt(event.target) : null);
        }}
        onBlur={event => {
          if (event.currentTarget.contains(event.relatedTarget)) return;
          setFocused(null);
          // Focus comes back only to a node swapped out from under it, not after it moved elsewhere.
          const left = event.target;
          queueMicrotask(() => { if (left.isConnected) focusKey.current = null; });
        }}>
        {map.nodes.map(node => <RoadmapItem key={node.key} node={node} m={m} label={labels.get(node.key)!} tabIndex={node.key === stop ? 0 : -1} lit={node.key === lit} far={!full(node)}
          isNew={node.kind === 'work' && fresh.has(node.workId)} project={names && node.projectId !== null ? names.get(node.projectId) ?? '' : null} open={openStable} />)}
      </ol>
    </div>
    <div ref={dates} className="roadmap-dates" aria-hidden="true">
      <div className="roadmap-today" />
      <span className="roadmap-date roadmap-date-pinned" data-kind="month" hidden />
      {marks.map(mark => <span key={mark.key} data-key={mark.key} data-kind={mark.kind} className="roadmap-date">{mark.label}</span>)}
    </div>
    <div className="roadmap-fade" aria-hidden="true" />
    <ZoomControls camera={camera} />
  </div></div>;
});

/**
 * The work of a project new since the user last left its roadmap: what the roadmap had then is taken
 * as it opens and kept while it shows, so the marks stay while they are read; leaving, the roadmap is
 * remembered as it is.
 */
function useRoadmapVisit(projectId: string, work: Snapshot['work']): ReadonlySet<string> {
  const record = useSeenRecord(projectId);
  const [before, setBefore] = useState<{ projectId: string; roadmap: SeenRecord['roadmap'] } | null>(null);
  // The work as last shown, by project: leaving one roadmap for another's, the one left is remembered with its own.
  const shown = useRef(new Map<string, Snapshot['work']>());
  useLayoutEffect(() => { shown.current.set(projectId, work); }, [projectId, work]);
  const loaded = record !== undefined;
  useEffect(() => {
    if (!loaded) return;
    setBefore({ projectId, roadmap: record?.roadmap ?? null });
    // Left: for another page, or as the window closes or reloads (which leave no page to unmount).
    const leave = () => {
      const left = shown.current.get(projectId) ?? [];
      rememberSeen(projectId, { roadmap: { at: new Date().toISOString(), ids: left.map(item => item.id) } }, left.map(workSubject));
    };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, [loaded, projectId]);
  const kept = before?.projectId === projectId ? before.roadmap : null;
  return useMemo(() => roadmapNew(kept ?? undefined, work.map(item => item.id)), [kept, work]);
}

/** The statistics at the left, of the time the roadmap shows; the tokens used each day, down its time line; then the roadmap, as wide as its lanes. */
function RoadmapSplit({ sources, several, reader, revision, fresh, label, empty, open, trail }: {
  sources: readonly RoadmapSource[];
  /** The projects shown together, by their IDs: their names, which each node says; absent for one project's roadmap. */
  several?: ReadonlyMap<string, string>;
  reader: StatisticsReader; revision: unknown; fresh: ReadonlySet<string>;
  /** What the list of nodes is called, and what shows without work. */
  label: string; empty: ReactNode;
  open(target: Target, options: OpenOptions): void;
  trail: ReactNode;
}) {
  const days = useDays(reader, revision);
  // The models' colours, the same in the chart and the statistics: from every model used.
  const palette = useMemo(() => modelPalette((days ?? []).flatMap(item => item.models)), [days]);
  const colour = useCallback((model: string | null) => palette(model, null), [palette]);
  const chart = useRef<RoadmapChart>(null);
  const [now] = useState(() => Date.now());
  const { rem, width } = useViewport();
  const m = useMemo(() => {
    const scaled = Object.fromEntries(Object.entries(measures).map(([key, value]) => [key, value * rem])) as Record<keyof typeof measures, number>;
    return { ...scaled, pitch: scaled.node + scaled.channel };
  }, [rem]);
  const side = statisticsWidth(width, m, rem), chartSide = chartWidth(rem);
  const lanes = lanesFor(width - side - chartSide, m);
  const map = useMemo(() => {
    const options = { show: 'all' as const, dayHeight: m.day, nodeHeight: m.height, gap: m.gap, week: m.week, lanes };
    return several ? roadmapOf(sources, options) : roadmap(sources[0]?.work ?? [], sources[0]?.projectId ?? '', options);
  }, [sources, several, m, lanes]);
  // Each work item by its node's key: its project and ID, and its title for its row in the statistics.
  const works = useMemo(() => new Map(sources.flatMap(source => source.work.map(item => [workKey(several ? source.projectId : null, item.id), { projectId: source.projectId, item }] as const))), [sources, several]);
  const titles = useMemo(() => new Map([...works].map(([key, { item }]) => [key, item.title])), [works]);
  const projects = useMemo(() => several && new Map([...works].map(([key, { projectId }]) => [key, { id: projectId, name: several.get(projectId) ?? '' }])), [works, several]);
  const openRow = (key: string) => { const work = works.get(key); if (work) open(workTarget(work.item.id), { projectId: work.projectId }); };
  // The time the roadmap shows, by whole days, from its start to today at most: between the padding at
  // its top and bottom (a pixel in, for the day there).
  const [shown, setShown] = useState<ShownTime | null>(null);
  // The work item of the node pointed at on the roadmap: its row in the statistics stands out.
  const [lit, setLit] = useState<string | null>(null);
  // The work item of the row pointed at in the statistics: its node stands out.
  const [marked, setMarked] = useState<string | null>(null);
  const follow = useRef<(camera: Camera, height: number) => void>(null);
  follow.current = (camera: Camera, height: number) => {
    chart.current?.paint(camera);
    const floor = (time: number) => { const date = new Date(time); date.setHours(0, 0, 0, 0); return date.getTime(); };
    const timeAt = (y: number) => yTime(map, (y - camera.y) / camera.scale - m.inset);
    const first = map.origin, from = Math.max(first, floor(timeAt(padding + 1))), to = Math.max(from + 86_400_000, Math.min(floor(now) + 86_400_000, floor(timeAt(height - padding - 1)) + 86_400_000));
    setShown(previous => previous && previous.from === from && previous.to === to && previous.first === first ? previous : { from, to, first, now });
  };
  // What the canvas is given stays the same while only the statistics change, so it does not draw again.
  const onCamera = useCallback((camera: Camera, height: number) => follow.current?.(camera, height), []);
  const beside = useMemo(() => <RoadmapStatistics ref={chart} map={map} inset={m.inset} days={days} now={now} colour={colour} />, [map, m.inset, days, now, colour]);
  const roadmapView = !map.nodes.length ? empty
    : <RoadmapCanvas map={map} m={m} label={label} names={several} open={open} openKey={reader.key} fresh={fresh} onCamera={onCamera} onLit={setLit} marked={marked}
      besideWidth={width - side - canvasWidth(lanes, m)} beside={beside} />;
  return <Page className="roadmap-page" breadcrumbs={trail}>
    <div className="statistics-split">
      <div className="statistics-side" style={{ minInlineSize: side }}>
        <RoadmapSideStatistics reader={reader} revision={revision} titles={titles} projects={projects || undefined} onOpen={openRow} shown={map.nodes.length ? shown : null} colour={colour} lit={lit} onMark={setMarked} />
      </div>
      <div className="statistics-roadmap">{roadmapView}</div>
    </div>
  </Page>;
}

/**
 * A project's statistics beside its roadmap, under its breadcrumb (`trail`: Plans, the project), with
 * all the project's work, so its history shows.
 */
export function RoadmapPage({ trail }: { trail: ReactNode }) {
  const { projectId, projectName, snapshot, revision, open } = useWindow();
  const fresh = useRoadmapVisit(projectId, snapshot.work);
  const sources = useMemo(() => [{ projectId, work: snapshot.work }], [projectId, snapshot.work]);
  const reader = useMemo<StatisticsReader>(() => ({ key: projectId, read: (from, to, unit) => api.projectStatistics(projectId, from, to, unit) }), [projectId]);
  return <RoadmapSplit sources={sources} reader={reader} revision={revision} fresh={fresh} open={open} trail={trail}
    label={'Work of ' + projectName + ', in the order it started'}
    empty={<EmptyState className="page-empty" icon={<RoadmapIcon />} title="No work yet" description={'Work items of ' + projectName + ' show here, in the order they happened.'} />} />;
}

const none: ReadonlySet<string> = new Set();
const allReader: StatisticsReader = { key: '', read: (from, to, unit) => api.allStatistics(from, to, unit) };

/**
 * All plans' statistics beside one roadmap of every active project's work together (`projects`, the
 * window's list), each node saying its project; read again as `revision` changes.
 */
export function AllRoadmapPage({ projects, revision, go, trail }: { projects: readonly Project[] | null; revision: unknown; go(place: Place): void; trail: ReactNode }) {
  const active = useMemo(() => (projects ?? []).filter(project => project.state === 'active'), [projects]);
  const names = useMemo(() => new Map(active.map(project => [project.id, project.name])), [active]);
  const [sources, setSources] = useState<RoadmapSource[] | null>(null);
  // Read again as the projects' work changes (its reports, states, titles and steps), not with every listing of the projects.
  const mark = JSON.stringify(active.map(project => [project.id, project.summary && [...project.summary.active, ...project.summary.closed].map(work => [work.id, work.state, work.title, work.steps?.done, work.outcome])]));
  useEffect(() => {
    if (!projects) return;
    let current = true;
    void Promise.all(active.map(project => api.snapshot(project.id).then((snapshot: Snapshot) => ({ projectId: project.id, work: snapshot.work }), () => null)))
      .then(read => { if (current) setSources(read.filter(source => source !== null)); });
    return () => { current = false; };
  }, [revision, mark, projects === null]);
  const open = useCallback((target: Target, options: OpenOptions) => go({ projectId: options.projectId!, target }), [go]);
  if (!sources) return <Page className="roadmap-page" breadcrumbs={trail}><Loading label="Reading the roadmap" /></Page>;
  return <RoadmapSplit sources={sources} several={names} reader={allReader} revision={revision} fresh={none} trail={trail}
    open={open} label="Work of every project, in the order it started"
    empty={<EmptyState className="page-empty" icon={<RoadmapIcon />} title="No work yet" description="Work items of every project show here, in the order they happened." />} />;
}
