// A project's roadmap, a page of its own beside its statistics: all its work in the order it
// happened, left to right on an axis of months and weeks, each week a column as wide as its work
// needs, then the work not started yet. Each work item is a node drawn as the parts strip draws a
// part (plan/WorkNode), joined by quiet lines that run between the lanes, never under a node: a
// work item's parts in their order (the heavier line), and each handoff to the work that continues
// it. The other end of a handoff in another project is a dashed node naming that project's work.
// Closed work is quieter than open; nothing pulses here (the hub and the plan page point at what
// waits on the person); work new since the user's last visit of the roadmap is marked New, until
// they leave it. The canvas fills the window below the header and scrolls both ways, opening at
// its newest end. Its nodes are a list in time order, each a link that says what it is and what it
// is joined to, and one stop for Tab: the arrow keys move along a lane and between lanes. The
// layout is roadmap.ts's, the lines routes.ts's.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { Button, Card, IconButton, Link, Popover, SegmentedControl } from '@envsemble/envui';
import { neighbour, roadmap, type Roadmap, type RoadmapMove, type RoadmapNode, type RoadmapShow } from './roadmap';
import { pathOf, routes, type Box } from './routes';
import { nodeFacts } from '../plan/parts';
import { MissingNode, WorkNode } from '../plan/WorkNode';
import { statuses } from '../plan/status';
import { SeenMark, StatusIcon } from '../ui/badges';
import { Hint } from '../ui/Hint';
import { roadmapNew, workSubject } from '../seen/marks';
import { rememberSeen, useSeenRecord } from '../seen/seenStore';
import type { SeenRecord } from '../../shared/seen';
import { EmptyState } from '../ui/EmptyState';
import { InfoIcon, RoadmapIcon } from '../ui/icons';
import { Page } from '../ui/Page';
import { ProjectAvatar } from '../projects/ProjectMenu';
import { shortDate, workNumber } from '../ui/format';
import { workTarget } from '../navigation/targets';
import { useWindow } from '../window/windowContext';
import type { Snapshot } from '../types';

/**
 * The canvas' measures in rem: a day of the axis where time runs evenly, a node's width and height
 * (a title of up to two lines, then its facts), the least gap between two nodes in a lane, the least
 * width of a column (room for its date), a lane (a node and the channel under it, where lines run),
 * the axis band, the inset around the nodes, and the least room on the axis for a month's long name
 * ("November 2026") and for its short one ("Nov").
 */
const measures = { day: 2, node: 14, gap: 1.75, column: 4.5, height: 4.375, lane: 5.625, axis: 3.25, inset: 1.5, monthLong: 9, monthShort: 3 };
type Metrics = Record<keyof typeof measures, number>;
/** The lanes the roadmap fills before it grows along time instead: about a window's height of them. */
const laneLimit = 6;

/** The root's font size in pixels, followed as it changes (a zoom resizes the window). */
function useRem(): number {
  const read = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const [rem, setRem] = useState(read);
  useEffect(() => {
    const follow = () => setRem(read());
    window.addEventListener('resize', follow);
    return () => window.removeEventListener('resize', follow);
  }, []);
  return rem;
}

const showLabels: Record<RoadmapShow, string> = { open: 'Open', closed: 'Closed', all: 'All' };
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat(undefined, { month: 'short' });
/** A month's name for the room its days have on the axis: long, short, or none (then no mark either: the weeks' dates say it). */
const monthLabel = (at: number, room: number, m: Metrics) => room >= m.monthLong ? monthName.format(at) : room >= m.monthShort ? monthShort.format(at) : null;
const iso = (time: number) => new Date(time).toISOString();

/** A node's box on the canvas, in pixels. */
const boxOf = (node: RoadmapNode, m: Metrics): Box => {
  const left = m.inset + node.x, top = m.axis + m.inset + node.lane * m.lane;
  return { left, top, right: left + m.node, bottom: top + m.height, middle: top + m.height / 2 };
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

/** What a node's link says: its number, title, status and steps, when it was worked on, what it is joined to, and whether it is new since the last visit. */
function labelOf(node: RoadmapNode, map: Roadmap, byKey: Map<string, RoadmapNode>, fresh: boolean): string {
  const joined = [
    ...map.edges.filter(edge => edge.to === node.key).map(edge => (edge.kind === 'part' ? 'after part ' : 'continues ') + nameOf(byKey.get(edge.from)!)),
    ...map.edges.filter(edge => edge.from === node.key).map(edge => (edge.kind === 'part' ? 'before part ' : 'continued in ') + nameOf(byKey.get(edge.to)!)),
  ];
  if (node.kind === 'elsewhere') return [nameOf(node) + ' ' + (node.link!.title ?? '') + ', in another project', ...joined].join('; ');
  if (node.kind === 'missing') return [workNumber(node.workId) + ', a part not in this project', ...joined].join('; ');
  const work = node.work!, facts = nodeFacts(work);
  const steps = facts.counts ? ', ' + facts.counts.done + ' of ' + facts.counts.total + ' steps done' : '';
  return [workNumber(work.id) + ' ' + work.title + ': ' + facts.status.label + steps, when(node), ...joined, fresh && 'new since your last visit'].filter(Boolean).join('; ');
}

/** The other end of a handoff in another project: dashed, its project's avatar and name; it opens there when Coord has that work. */
function ElsewhereNode({ node, label, tabIndex, onOpen }: { node: RoadmapNode; label: string; tabIndex: number; onOpen: (() => void) | null }) {
  const link = node.link!;
  const ended = link.state === 'closed' && link.outcome ? statuses[link.outcome].label : null;
  const title = <Hint content={link.title} rest cut><span className="work-node-title-text">{link.title ?? workNumber(link.workId)}</span></Hint>;
  const head = <span className="work-node-head">
    {link.projectId ? <ProjectAvatar project={{ id: link.projectId, name: link.projectName }} /> : <StatusIcon status={statuses.unknown} decorative />}
    {onOpen ? <Link href="#" underline={false} data-row-target draggable={false} className="work-node-title" aria-label={label} tabIndex={tabIndex}
      onClick={(event: MouseEvent) => { event.preventDefault(); onOpen(); }}>{title}</Link>
      : <span className="work-node-title" aria-hidden="true">{title}</span>}
  </span>;
  const facts = <span className="work-node-facts" aria-hidden="true">{link.projectName} {workNumber(link.workId)}{ended && ' · ' + ended}</span>;
  return onOpen ? <Card interactive padding={0} background="page" className="work-node work-node-elsewhere" data-quiet={node.closed ? '' : undefined}>{head}{facts}</Card>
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

/** The canvas: the weeks and the work not started, the axis, the lines between the lanes, and the nodes as a list in time order. */
function RoadmapCanvas({ map, m, projectName, scrollKey, fresh }: { map: Roadmap; m: Metrics; projectName: string; scrollKey: string; fresh: ReadonlySet<string> }) {
  const { open } = useWindow();
  const scroller = useRef<HTMLDivElement>(null);
  const byKey = useMemo(() => new Map(map.nodes.map(node => [node.key, node])), [map]);
  const width = m.inset * 2 + map.width, height = m.axis + m.inset * 2 + map.lanes * m.lane - (m.lane - m.height);
  const lines = useMemo(() => routes(map.nodes, map.edges, node => boxOf(node, m), { top: m.axis + m.inset, pitch: m.lane, height: m.height }), [map, m]);
  // One stop for Tab: the node last moved to, else the newest; the arrow keys move from there.
  const [active, setActive] = useState<string | null>(null);
  const stop = active !== null && byKey.has(active) ? active : map.nodes.at(-1)?.key ?? null;
  // The node pointed at, else the one the keyboard is on: its lines stand out and the rest step back, so a long one can be followed.
  const [pointed, setPointed] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const lit = pointed ?? focused;
  const keyAt = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key ?? null;
  // Open at the newest end: scrolled to the right, and down to the lane of the latest work when it is out of sight.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    element.scrollLeft = element.scrollWidth;
    const latest = map.nodes.reduce<RoadmapNode | null>((best, node) => !best || node.x >= best.x ? node : best, null);
    if (!latest) return;
    const box = boxOf(latest, m);
    if (box.bottom > element.clientHeight) element.scrollTop = box.middle - (element.clientHeight + m.axis) / 2;
  }, [scrollKey]);
  // The work fades out at the frame's edges, as the parts strip does: two still overlays beside the
  // canvas, clear of its scrollbars, which only a resize (of the frame or of the canvas) measures again.
  // Nothing is done as it scrolls.
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = scroller.current, outer = frame.current, canvas = element?.firstElementChild;
    if (!element || !outer || !canvas) return;
    const measure = () => {
      outer.style.setProperty('--roadmap-bar-inline', element.offsetWidth - element.clientWidth + 'px');
      outer.style.setProperty('--roadmap-bar-block', element.offsetHeight - element.clientHeight + 'px');
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  // A month's name or a week's date stays at the frame's edge while its column shows; where what shows
  // of the column is too narrow for it, it would be cut there, so it fades instead. The browser says
  // when a label is cut (an observer, not a handler of every scroll).
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.closest('.roadmap-month, .roadmap-week')?.toggleAttribute('data-cut', entry.intersectionRatio < 1);
    }, { root: element, threshold: 1 });
    for (const label of element.querySelectorAll('.roadmap-axis-text')) observer.observe(label);
    return () => observer.disconnect();
  }, [map, m]);
  const move = (event: KeyboardEvent<HTMLOListElement>) => {
    const moves: Record<string, RoadmapMove> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: 'first', End: 'last' };
    const way = moves[event.key];
    const from = (event.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
    if (!way || !from || event.altKey || event.ctrlKey || event.metaKey) return;
    const to = neighbour(map, from, way);
    event.preventDefault();
    if (to) event.currentTarget.querySelector<HTMLElement>(`[data-key="${CSS.escape(to)}"] :is(a, [tabindex])`)?.focus();
  };
  // Each week is a column, every other one shaded, so their widths show; each holds the work that started in it.
  const weeks = map.weeks;
  const datedEnd = map.later ?? map.width;
  const columns = [...weeks.map(week => week.x), map.today, datedEnd];
  return <div ref={frame} className="roadmap-frame" style={{ '--roadmap-axis': m.axis + 'px' } as CSSProperties}>
    <div ref={scroller} className="roadmap">
      <div className="roadmap-canvas" style={{ inlineSize: width, minBlockSize: `max(100%, ${height}px)` }}>
        {columns.slice(0, -1).map((x, index) => <div key={x} className="roadmap-column" data-shaded={(columns.length - 2 - index) % 2 ? '' : undefined} aria-hidden="true"
          style={{ insetInlineStart: m.inset + x, inlineSize: columns[index + 1] - x }} />)}
        {map.later !== null && <div className="roadmap-later" aria-hidden="true" style={{ insetInlineStart: m.inset + datedEnd }} />}
        {/* The month's name and each column's date stay in sight at the frame's edge while their column shows. */}
        <div className="roadmap-axis" aria-hidden="true">
          {map.months.map((month, index) => {
            const end = Math.min(map.months[index + 1]?.x ?? datedEnd, datedEnd);
            const label = monthLabel(month.at, end - month.x, m);
            return label && <div key={month.at} className="roadmap-month" style={{ insetInlineStart: m.inset + month.x, inlineSize: end - month.x }}><span className="roadmap-month-label"><span className="roadmap-axis-text">{label}</span></span></div>;
          })}
          {[...weeks.map(week => shortDate(iso(week.at))), 'Today'].map((label, index) => {
            const x = columns[index], end = columns[index + 1];
            return end > x && <div key={x} className="roadmap-week" data-today={index === weeks.length ? '' : undefined} style={{ insetInlineStart: m.inset + x, inlineSize: end - x }}><span className="roadmap-week-label"><span className="roadmap-axis-text">{label}</span></span></div>;
          })}
          {map.later !== null && <span className="roadmap-later-label" style={{ insetInlineStart: m.inset + datedEnd }}>Not started</span>}
        </div>
        <svg className="roadmap-edges" width={width} height={height} aria-hidden="true" data-lit={lit ? '' : undefined}>
          <Arrowheads />
          {lines.map(({ edge, points }) => {
            const on = lit !== null && (edge.from === lit || edge.to === lit);
            return <path key={edge.from + '>' + edge.to} data-kind={edge.kind} data-lit={on ? '' : undefined} d={pathOf(points)} markerEnd={'url(#roadmap-arrow-' + (on ? 'lit' : edge.kind) + ')'} />;
          })}
        </svg>
        {/* A node reached by the keyboard comes wholly into view, clear of the axis. */}
        <ol className="roadmap-nodes" aria-label={'Work of ' + projectName + ', in the order it started'} onKeyDown={move}
          onPointerOver={event => setPointed(keyAt(event.target))} onPointerLeave={() => setPointed(null)}
          onFocus={event => {
            const item = event.target.closest<HTMLElement>('.roadmap-node');
            item?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            if (item?.dataset.key) setActive(item.dataset.key);
            setFocused(event.target.matches(':focus-visible') ? keyAt(event.target) : null);
          }}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null); }}>
          {map.nodes.map(node => {
            const isNew = node.kind === 'work' && fresh.has(node.workId);
            const box = boxOf(node, m), label = labelOf(node, map, byKey, isNew), tabIndex = node.key === stop ? 0 : -1;
            let content: ReactNode;
            if (node.kind === 'work') {
              const work = node.work!, facts = nodeFacts(work);
              content = <WorkNode reference={workNumber(work.id)} title={work.title} status={facts.status} counts={facts.counts} planning={facts.planning} quiet={node.closed}
                mark={isNew && <SeenMark mark="new" />} label={label} tabIndex={tabIndex} onOpen={() => open(workTarget(work.id))} />;
            } else if (node.kind === 'elsewhere') {
              const link = node.link!;
              content = <ElsewhereNode node={node} label={label} tabIndex={tabIndex} onOpen={link.projectId && link.title !== null ? () => open(workTarget(link.workId), { projectId: link.projectId! }) : null} />;
            } else {
              content = <MissingNode workId={node.workId} label={label} tabIndex={tabIndex} />;
            }
            return <li key={node.key} data-key={node.key} className="roadmap-node" style={{ insetInlineStart: box.left, insetBlockStart: box.top, inlineSize: box.right - box.left, blockSize: m.height }}>{content}</li>;
          })}
        </ol>
      </div>
    </div>
    <div className="roadmap-fade" data-end="start" aria-hidden="true" />
    <div className="roadmap-fade" data-end="end" aria-hidden="true" />
  </div>;
}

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

/**
 * A project's roadmap, from the hub filtered to the project, under its breadcrumb (`trail`: Plans,
 * the project). It shows all the project's work by default, so its history shows; Open and Closed narrow it.
 */
export function RoadmapPage({ trail }: { trail: ReactNode }) {
  const { projectId, projectName, snapshot } = useWindow();
  const [show, setShow] = useState<RoadmapShow>('all');
  const fresh = useRoadmapVisit(projectId, snapshot.work);
  const rem = useRem();
  const m = useMemo(() => Object.fromEntries(Object.entries(measures).map(([key, value]) => [key, value * rem])) as Metrics, [rem]);
  const map = useMemo(() => roadmap(snapshot.work, projectId, { show, dayWidth: m.day, nodeWidth: m.node, gap: m.gap, column: m.column, lanes: laneLimit }), [snapshot.work, projectId, show, m]);
  return <Page title="Roadmap" className="roadmap-page" breadcrumbs={trail} controlSize="sm"
    actions={snapshot.work.length > 0 && <SegmentedControl aria-label="Work shown" size="sm" value={show} onValueChange={value => setShow(value as RoadmapShow)}
      items={(['open', 'closed', 'all'] as const).map(value => ({ value, label: showLabels[value], count: map.counts[value] }))} />}
    meta={<Popover aria-label="About the roadmap" title="About the roadmap" width="lg" trigger={<IconButton variant="ghost" icon={<InfoIcon />} aria-label="About the roadmap" />}>
      <div className="info-body">
        <p>
          Every work item of the project, in the week its work started (its first agent report, or when it was made), in the order it started.
          Each week is a column that holds its work whole, so a busy week is wider than a quiet one. Work joined to work before it goes on in the same lane.
        </p>
        <p>Work nobody has started yet has no date: it stands after today, under Not started, in the order it is to be done.</p>
        <p>
          The heavier lines join a work item’s parts in their order; the thin ones, a handoff to the work that continues it. Point at a work item to
          bring its lines forward. Work in another project is dashed; it opens there. Closed work is quieter. The arrow keys move along a lane and between lanes.
        </p>
        <p>All the work shows, closed too, so its history shows; Open and Closed narrow it. Work that is new since you last left the roadmap is marked New, until you leave it again.</p>
      </div>
    </Popover>}>
    {!snapshot.work.length ? <EmptyState className="page-empty" icon={<RoadmapIcon />} title="No work yet" description={'Work items of ' + projectName + ' show here, in the order they happened.'} />
      : !map.nodes.length ? <EmptyState className="page-empty" icon={<RoadmapIcon />} title={show === 'open' ? 'No open work' : 'No closed work'} action={<Button variant="secondary" onClick={() => setShow('all')}>Show all work</Button>} />
      : <RoadmapCanvas map={map} m={m} projectName={projectName} scrollKey={projectId + ':' + show} fresh={fresh} />}
  </Page>;
}
