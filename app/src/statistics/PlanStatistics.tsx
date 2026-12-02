// A plan's statistics, at the end of its page, below its plan, side column and shelf: its timeline
// (one lane per session and subagent with its working stretches and its waits for the person,
// parallel work one lane above another, now marked, to zoom and move along) beside a side rail of its
// headline figures and its agent time and tokens by model and reasoning effort. A work item of
// several parts has one: every part's agents in one timeline and its figures for all of them, or for
// one part picked.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Button, SegmentedControl, Text } from '@envsemble/envui';
import { IconChevronRight } from '@envsemble/envui/icons/ChevronRight';
import { IconExpandMore } from '@envsemble/envui/icons/ExpandMore';
import type { Work, WorkSession, WorkStatistics, WorkTimeline } from '../types';
import { aiModel, withEffort } from '../ui/aiModels';
import { ModelName } from '../ui/ModelName';
import { orderModels } from '../ui/modelColours';
import { absoluteDate, compactNumber, duration, plural } from '../ui/format';
import { StatsCard } from '../ui/statistics';
import { useWindow } from '../window/windowContext';
import { sessionTitle, usePartsTimelines } from '../plan/WorkSessions';
import { AgentTime, measuredSection, shortId, useHostNow } from '../plan/LiveAgentTime';
import { liveActiveMs, liveAgentMs, type LiveActivity } from '../plan/agentTime';
import { harnessNames, panView, roughDuration, timelineLine, timelineSpan, zoomView, type TimeView } from '../plan/sessions';
import { workParts } from '../plan/parts';
import { activeFromTimeline, combineSessions, combineStatistics, combineTimelines, stageSpans, unionMs, type PartsLane } from '../plan/combine';
import { foldedScale, linearScale, type TimeScale } from './timeScale';
import { agentTimeNote, effortRows } from './workStatistics';
import { useStickyColumn } from '../ui/stickyColumn';

/** A part of the statistics, under its heading (the statistics' own is the h2). */
function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return <section className="plan-statistics-section" aria-label={title}>
    <div className="section-toolbar"><Text render={<h3 />} variant="title">{title}</Text>{note}</div>
    {children}
  </section>;
}

/** Agent time and tokens by model and effort, in the rail: each model with its maker's mark, the most time first. */
function ByModel({ statistics }: { statistics: WorkStatistics | null }) {
  const models = statistics?.models.filter(model => model.agentMs > 0 || (model.tokens ?? 0) > 0) ?? [];
  if (!models.length) return <Text variant="body-sm" emphasis="muted">No model was reported for this plan yet.</Text>;
  return <ul className="statistics-models" aria-label="Agent time and tokens by model and effort">
    {orderModels(effortRows(models)).map(row => <li key={row.model + ':' + row.effort}>
      <ModelName model={row.model} effort={row.effort} />
      <span className="statistics-model-facts">{duration(row.agentMs)}{row.tokens !== null && ' · ' + compactNumber(row.tokens) + ' tokens'}</span>
    </li>)}
  </ul>;
}

type Zoom = 'folded' | 'all';
type Lane = PartsLane;
/** A part of the work item, as the timeline names it: its ID, number and title. */
export interface TimelinePart { id: string; number: number; title: string }
/**
 * A row of the chart: a lane, or the row over a session's many subagents (`folded`: them), which
 * folds and opens them; folded, it draws their stretches together.
 */
interface Row { lane: Lane; folded?: Lane[]; open?: boolean }
/** A session with more subagents than this shows them folded into one lane at first. */
const foldOver = 2;
/** A lane's name: the model doing its work, with its effort; else its harness, or "Subagent". */
function laneName(lane: Lane, sessions: WorkSession[]) {
  if (lane.model) return withEffort(aiModel(lane.model).name, lane.effort);
  const session = sessions.find(item => item.session === lane.session);
  return lane.subagent ? 'Subagent' : session ? harnessNames[session.harness] : 'Session';
}
/** The time a lane worked: its stretches' time, two parts' stretches over the same time counted once. */
const laneWork = (lane: Lane) => unionMs(lane.working.map(([from, to]) => [Date.parse(from), Date.parse(to)] as const));
const sessionName = (id: string, sessions: WorkSession[]) => { const session = sessions.find(item => item.session === id); return session ? sessionTitle(session) : 'session ' + shortId(id); };
/** What a row's name does not say: its session's title and harness, the subagent (or how many are folded), the time it worked. */
function rowDetail({ lane, folded }: Row, sessions: WorkSession[]) {
  const session = sessions.find(item => item.session === lane.session);
  if (folded) return plural(folded.length, 'subagent') + ' of ' + sessionName(lane.session, sessions) + ' · ' + duration(folded.reduce((total, item) => total + laneWork(item), 0)) + ' of work';
  return [
    lane.subagent ? 'Subagent ' + shortId(lane.subagent) + ' of ' + sessionName(lane.session, sessions) : session ? sessionTitle(session) : 'Session ' + shortId(lane.session),
    session && harnessNames[session.harness], laneName(lane, sessions), duration(laneWork(lane)) + ' of work',
  ].filter(Boolean).join(' · ');
}
/**
 * The chart's rows: every lane, in order, except that a session's subagents, when more than
 * `foldOver`, come under a row of their own that folds them into it, as they start, or opens them
 * (`open`, by session).
 */
function chartRows(lanes: Lane[], open: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  for (let index = 0; index < lanes.length;) {
    const lane = lanes[index];
    let end = index;
    while (end < lanes.length && lanes[end].subagent && lanes[end].session === lane.session) end++;
    const run = lanes.slice(index, end);
    if (!lane.subagent || run.length <= foldOver) { rows.push({ lane }); index++; continue; }
    const opened = open.has(lane.session);
    const together = (kind: 'working' | 'waiting') => opened ? [] : run.flatMap(item => item[kind]);
    const parts = (kind: 'working' | 'waiting') => opened ? [] : run.flatMap(item => item.parts[kind]);
    rows.push({ lane: { ...lane, subagent: '*', model: null, effort: null, working: together('working'), waiting: together('waiting'), parts: { working: parts('working'), waiting: parts('waiting') } }, folded: run, open: opened });
    if (opened) rows.push(...run.map(item => ({ lane: item })));
    index = end;
  }
  return rows;
}
/** A part's time across every lane: its stretches, those within half an hour of each other joined. */
function partTime(lanes: Lane[], part: string): [number, number][] {
  const stretches = lanes.flatMap(lane => lane.working.flatMap(([from, to], index) => lane.parts.working[index] === part ? [[Date.parse(from), Date.parse(to)] as [number, number]] : []));
  const joined: [number, number][] = [];
  for (const [from, to] of stretches.sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && from <= last[1] + 30 * 60_000) last[1] = Math.max(last[1], to); else joined.push([from, to]);
  }
  return joined;
}
const stretchLabels = { working: 'Working', waiting: 'Waiting for you' } as const;
/** A stretch under the pointer, and where the pointer is in the chart. */
interface Tip { row: Row; kind: 'working' | 'waiting'; from: string; to: string; part: string; x: number; y: number }
const dayName = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/**
 * The plan's timeline: a lane per session and subagent (subagents under their session; many of them
 * under a row that folds them into it and opens them), each working stretch and wait for the person
 * on one scale of time up to now; where lanes overlap, agents worked in parallel. At first its idle
 * time is folded: each stretch of time when anything worked as wide as its time, each idle gap a
 * narrow break, the work after a long one marked with how long it was, ending with the last work and
 * without the now line. As it passed shows time as it
 * passed, where Shift and the mouse wheel zoom around the pointer and dragging moves
 * along time, as the arrow keys do on the focused chart. Each stretch says on hover what it was,
 * when, how long, which model and, for a work item of several parts, which part.
 *
 * For several parts (`parts`), a lane per part comes first, showing when the part was worked on:
 * pointing at one (or at any stretch) lights that part's time (`lit`), the other parts' stretches
 * dimmed; a click chooses it (`onChoose`), and again, all of them.
 */
function Timeline({ timeline, sessions, live, parts, lit, chosen, onPoint, onChoose }: {
  timeline: { lanes: Lane[]; waitedMs: number }; sessions: WorkSession[]; live: LiveActivity | null;
  parts: TimelinePart[]; lit: string | null; chosen: string | null; onPoint(part: string | null): void; onChoose(part: string): void;
}) {
  const [preset, setPreset] = useState<Zoom | null>('folded');
  const [view, setView] = useState<TimeView | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const chart = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; view: TimeView; moved: boolean } | null>(null);
  const rows = useMemo(() => chartRows(timeline.lanes, open), [timeline, open]);
  const fold = (session: string, now: boolean) => setOpen(was => { const next = new Set(was); if (now) next.add(session); else next.delete(session); return next; });
  // Now moves along while agents work.
  const now = useHostNow(live);
  const asWorkTimeline = timeline as unknown as WorkTimeline;
  const whole = timelineSpan(asWorkTimeline, now, 'all', live !== null);
  const folded = preset === 'folded';
  const { start, end } = preset && preset !== 'folded' ? timelineSpan(asWorkTimeline, now, preset, live !== null) : view && !folded ? view : whole;
  const span = end - start;
  const stretches = useMemo(() => timeline.lanes.flatMap(lane => [...lane.working, ...lane.waiting].map(([from, to]) => [Date.parse(from), Date.parse(to)] as const)), [timeline]);
  // Folded, time ends with the last work, so the idle time since then leaves no gap.
  const scale: TimeScale = folded ? foldedScale(stretches, Math.max(...stretches.map(([, to]) => to)), dayName) : linearScale(start, end);
  const show = (next: TimeView) => { setPreset(null); setView(next); };
  /** The tracks' left edge and width on screen, where time is drawn. */
  const track = () => chart.current?.querySelector('.timeline-track')?.getBoundingClientRect() ?? null;
  // Shift and the wheel zoom around the pointer (Chromium turns a shifted wheel sideways), on time as it passed.
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!event.shiftKey || folded) return;
      const box = track(), delta = event.deltaY || event.deltaX;
      if (!box || !delta) return;
      event.preventDefault();
      const at = start + Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1) * span;
      show(zoomView({ start, end }, delta > 0 ? 1.25 : 0.8, at, whole));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  });
  const keys = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Home') { event.preventDefault(); setPreset('folded'); return; }
    if (folded) return;
    const step = span / 10, middle = start + span / 2;
    const moves: Record<string, () => TimeView> = {
      ArrowLeft: () => panView({ start, end }, -step, whole), ArrowRight: () => panView({ start, end }, step, whole),
      ArrowUp: () => zoomView({ start, end }, 0.8, middle, whole), '+': () => zoomView({ start, end }, 0.8, middle, whole), '=': () => zoomView({ start, end }, 0.8, middle, whole),
      ArrowDown: () => zoomView({ start, end }, 1.25, middle, whole), '-': () => zoomView({ start, end }, 1.25, middle, whole),
    };
    const move = moves[event.key];
    if (move) { event.preventDefault(); show(move()); }
  };
  const down = (event: PointerEvent) => {
    // A button in the chart (folding subagents, a part's name) takes its own click.
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    drag.current = { x: event.clientX, view: { start, end }, moved: false };
    if (!folded) (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };
  /** The stretch under the pointer: its row, kind, times and part. */
  const stretchAt = (target: EventTarget) => {
    const bar = (target as HTMLElement).closest<HTMLElement>('.timeline-bar');
    if (!bar) return null;
    const row = rows[Number(bar.dataset.row)], kind = bar.dataset.kind as Tip['kind'], index = Number(bar.dataset.index);
    const [from, to] = row.lane[kind][index];
    return { row, kind, from, to, part: row.lane.parts[kind][index] ?? '' };
  };
  const move = (event: PointerEvent) => {
    const box = track();
    if (drag.current && box && !folded) {
      if (Math.abs(event.clientX - drag.current.x) > 3) drag.current.moved = true;
      if (drag.current.moved) {
        setTip(null);
        const from = drag.current.view;
        show(panView(from, -(event.clientX - drag.current.x) / box.width * (from.end - from.start), whole));
        return;
      }
    }
    const own = chart.current?.getBoundingClientRect();
    const found = stretchAt(event.target);
    if (!found || !own) { setTip(null); if (!(event.target as HTMLElement).closest('.timeline-part-lane')) onPoint(null); return; }
    if (parts.length) onPoint(found.part);
    setTip({ ...found, x: event.clientX - own.left, y: event.clientY - own.top });
  };
  const up = (event: PointerEvent) => {
    // A click (no drag) on a stretch chooses its part.
    const clicked = drag.current && !drag.current.moved;
    drag.current = null;
    const found = clicked && parts.length ? stretchAt(event.target) : null;
    if (found?.part) onChoose(found.part);
  };
  const place = (from: number, to: number) => {
    const a = Math.max(0, scale.x(from)), b = Math.min(1, scale.x(to));
    return b > a || (b === a && a > 0 && a < 1) ? { left: a * 100 + '%', width: Math.max(0, b - a) * 100 + '%' } : null;
  };
  const working = timeline.lanes.reduce((sum, lane) => sum + laneWork(lane), 0);
  const shownAs = folded ? 'with idle time folded' : 'shown from ' + absoluteDate(new Date(start).toISOString()) + ' to ' + absoluteDate(new Date(end).toISOString());
  const summary = plural(timeline.lanes.length, 'lane') + ', ' + duration(working) + ' of work' + (timeline.waitedMs ? ', ' + duration(timeline.waitedMs) + ' waiting for you' : '') + ', ' + shownAs + '.';
  const partNamed = (id: string) => { const part = parts.find(item => item.id === id); return part ? 'Part ' + part.number + ' · ' + part.title : null; };
  const name = (row: Row) => {
    const { lane } = row;
    if (row.folded) return <Button variant="ghost" size="sm" className="timeline-fold" start={row.open ? <IconExpandMore /> : <IconChevronRight />} aria-expanded={row.open}
      aria-label={plural(row.folded.length, 'subagent') + ' of ' + sessionName(lane.session, sessions)} onClick={() => fold(lane.session, !row.open)}>{plural(row.folded.length, 'subagent')}</Button>;
    return lane.model ? <ModelName model={lane.model} effort={lane.effort} detail={rowDetail(row, sessions)} /> : laneName(lane, sessions);
  };
  return <Section title="Timeline" note={<SegmentedControl aria-label="Timeline span" size="sm" value={preset ?? ''} onValueChange={value => setPreset(value as Zoom)}
    items={[{ value: 'folded', label: 'Idle time folded' }, { value: 'all', label: 'As it passed' }]} />}>
    {timeline.lanes.length ? <>
      <div ref={chart} className="timeline" role="group" aria-roledescription="timeline" aria-label={summary} aria-describedby="timeline-help" tabIndex={0} data-folded={folded ? '' : undefined}
        onKeyDown={keys} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { if (!drag.current) { setTip(null); onPoint(null); } }}>
        <div className="timeline-axis" aria-hidden="true">
          {/* Each tick's date slides along by where it is: right of its line at the start, left of it at the end, over it between, so it stays inside the chart. */}
          {scale.ticks.map(tick => <span key={tick.at} className="timeline-tick" style={{ left: scale.x(tick.at) * 100 + '%', '--tick-x': scale.x(tick.at) } as CSSProperties}><span className="timeline-tick-label">{tick.label}</span></span>)}
          {scale.breaks.map(at => <span key={at} className="timeline-break" style={{ left: at * 100 + '%' }} />)}
        </div>
        {parts.length > 0 && <div className="timeline-parts" role="group" aria-label="Parts">
          {parts.map(part => <div key={part.id} className="timeline-lane timeline-part-lane" data-lit={lit === part.id ? '' : undefined} data-chosen={chosen === part.id ? '' : undefined}
            onPointerEnter={() => onPoint(part.id)} onClick={event => { if (!(event.target as HTMLElement).closest('button')) onChoose(part.id); }}>
            <span className="timeline-lane-name"><Button variant="ghost" size="sm" className="timeline-part-name" aria-pressed={chosen === part.id} onClick={() => onChoose(part.id)} onFocus={() => onPoint(part.id)} onBlur={() => onPoint(null)}>
              <span className="timeline-part-number">Part {part.number}</span> <span className="timeline-part-title">{part.title}</span>
            </Button></span>
            <div className="timeline-track" aria-hidden="true">{partTime(timeline.lanes, part.id).map(([from, to], at) => { const style = place(from, to); return style && <span key={at} className="timeline-part-bar" style={style} />; })}</div>
          </div>)}
        </div>}
        {rows.map((row, index) => <div key={row.lane.session + '/' + (row.lane.subagent ?? '')} className="timeline-lane" data-subagent={row.lane.subagent ? '' : undefined} data-folded={row.folded ? '' : undefined}
          aria-hidden={row.folded ? undefined : true}>
          <span className="timeline-lane-name" title={row.folded ? undefined : rowDetail(row, sessions)}>{name(row)}</span>
          <div className="timeline-track" aria-hidden="true">
            {(['waiting', 'working'] as const).map(kind => row.lane[kind].map(([from, to], at) => {
              const style = place(Date.parse(from), Date.parse(to));
              return style && <span key={kind + at} className="timeline-bar" data-kind={kind} data-row={index} data-index={at} data-dim={lit && row.lane.parts[kind][at] !== lit ? '' : undefined} style={style} />;
            }))}
          </div>
        </div>)}
        {!folded && end >= now - 1000 && <span className="timeline-now" aria-hidden="true" />}
        {tip && <div className="timeline-tip" role="tooltip" data-flip={tip.x > (chart.current?.clientWidth ?? 0) - 320 ? '' : undefined} style={{ left: tip.x, top: tip.y }}>
          <strong>{stretchLabels[tip.kind]}</strong>
          <span>{absoluteDate(tip.from)} – {absoluteDate(tip.to)} · {duration(Math.max(0, Date.parse(tip.to) - Date.parse(tip.from)))}</span>
          {partNamed(tip.part) && <span>{partNamed(tip.part)}</span>}
          <span className="muted">{rowDetail(tip.row, sessions)}</span>
        </div>}
      </div>
      <p id="timeline-help" className="timeline-legend muted"><span className="timeline-key" data-kind="working" /> working <span className="timeline-key" data-kind="waiting" /> waiting for you · {folded
        ? <>idle time folded <span className="timeline-key" data-kind="break" /> (As it passed shows it as it was)</>
        : <><span className="timeline-key" data-kind="now" /> now · Shift and the wheel zoom, dragging moves; on the focused chart the arrow keys move and zoom, Home folds the idle time again</>}{parts.length > 0 && ' · point at a part to see its time, click to choose it'}</p>
    </> : <p className="muted">No session has worked on this plan since Coord began recording when agents work.</p>}
  </Section>;
}

/**
 * The headline figures, one under another in the side rail: agent time (counting up while agents
 * work), the time at least one worked, tokens and sessions; then time and tokens by model and effort,
 * and how agent time was counted. `own`: the figures are one work item's (or part's) own, which the
 * project listing's live totals add to; else they add up several parts, the time at least one agent
 * worked counted across them from the timeline (`activeMs`, null until it is read).
 */
function Rail({ statistics, own, sessions, line, activeMs, live }: { statistics: WorkStatistics | null; own: Work | null; sessions: WorkSession[]; line: string | null; activeMs: number | null | undefined; live: LiveActivity | null }) {
  const { listed } = useWindow();
  const totals = (own && listed(own.id)?.statistics) ?? statistics ?? null;
  const now = useHostNow(live);
  const active = activeMs !== undefined ? activeMs : totals ? liveActiveMs(totals.activeMs, live, now, totals.lastReport, liveAgentMs(totals.agentMs, live, now)) : null;
  const column = useStickyColumn<HTMLElement>();
  return <aside ref={column} className="statistics-rail" aria-label="Headline figures">
    <StatsCard label="Agent time" value={totals ? <AgentTime totals={totals} activity={live} description={statistics ? agentTimeNote(statistics) : 'Every agent’s working time, added up'} after={statistics ? [measuredSection(statistics)] : []} /> : '—'} note="every agent's time added up" />
    <StatsCard label="At least one agent working" value={active !== null ? duration(active) : '—'} note={totals?.unmergedMs ? roughDuration(totals.unmergedMs) + ' estimated and added as is' : 'agents working at once count once'} />
    <StatsCard label="Tokens" value={statistics?.tokens != null ? compactNumber(statistics.tokens) : '—'} note={statistics?.tokenKinds ? 'measured from session logs' : statistics?.tokens != null ? 'self-reported' : 'none reported yet'} />
    <StatsCard label="Sessions" value={sessions.length || '—'} note={line ?? undefined} />
    <section className="statistics-rail-section" aria-label="By model and effort">
      <Text variant="body-sm" emphasis="muted">By model and effort</Text>
      <ByModel statistics={statistics} />
    </section>
    {statistics && statistics.reports > 0 && <Text variant="caption" emphasis="muted">{agentTimeNote(statistics)}</Text>}
  </aside>;
}

/**
 * A plan's statistics, the last section of its page: under its heading, the timeline beside the side
 * rail. For a work item of several parts, the timeline has every part's agents, with a lane per part
 * at its top: pointing at a part lights its time, a click chooses it, and the rail's figures, models
 * and sessions are then that part's alone, until it is clicked again or All parts. `sessionLists`:
 * each work item's sessions, as the page has read them. `reveal`: the page was opened at its
 * statistics, which come into view.
 */
export function WorkStatistics({ work, sessionLists, reveal = false }: { work: Work; sessionLists: WorkSession[][] | null; reveal?: boolean }) {
  const { snapshot } = useWindow();
  // Agent time is as reported: Coord no longer counts it up live.
  const live = null;
  const parts = workParts(work, snapshot);
  const all = parts ? parts.parts.flatMap(part => part.work ? [part.work] : []) : [work];
  const ids = all.map(item => item.id);
  const [pick, setPick] = useState<{ whole: string; part: string | null } | null>(null);
  const chosen = pick && parts && pick.whole === parts.whole.id && ids.includes(pick.part ?? '') ? pick.part : null;
  const [pointed, setPointed] = useState<string | null>(null);
  const lit = pointed ?? chosen;
  const shown = chosen ? all.filter(item => item.id === chosen) : all;
  const timelines = usePartsTimelines(ids, '');
  const section = useRef<HTMLElement>(null);
  useEffect(() => { if (reveal) section.current?.scrollIntoView({ block: 'start' }); }, []);
  const at = (item: Work) => ids.indexOf(item.id);
  // The sessions of the part chosen (or all) for the figures; every part's for the chart's lanes, which show every part.
  const sessions = useMemo(() => sessionLists ? combineSessions(shown.map(item => sessionLists[at(item)])) : [], [sessionLists, chosen]);
  const allSessions = useMemo(() => sessionLists ? combineSessions(sessionLists) : [], [sessionLists]);
  // The chart: every part's agents, each stretch with its part, put together again as the timelines
  // are read again or the parts' dates change.
  const dates = all.map(item => [item.created, item.accepted, item.completed].join()).join('|');
  const timeline = useMemo(() => {
    const readIds = timelines ? ids.filter((_, index) => timelines[index] !== null) : [];
    const read = timelines?.filter((item): item is WorkTimeline => item !== null);
    return read?.length ? combineTimelines(read, stageSpans(all), all.length === 1, readIds) : null;
  }, [timelines, dates]);
  // The figures: the part chosen, or all of them.
  const one = shown.length === 1 ? shown[0] : null;
  const statistics = (one ? one.statistics : combineStatistics(shown.map(item => item.statistics))) ?? null;
  // Several parts: counted across them from the timeline, unknown until it is read.
  const activeMs = one ? undefined : timeline ? activeFromTimeline(timeline, statistics?.unmergedMs ?? 0) : null;
  const line = one ? timelineLine(timelines?.[at(one)] ?? null, one) : timeline && timelineLine(timeline, parts?.whole ?? work);
  const timelineParts: TimelinePart[] = parts ? parts.parts.flatMap(part => part.work ? [{ id: part.id, number: part.number, title: part.work.title }] : []) : [];
  const litPart = timelineParts.find(part => part.id === lit);
  const choose = (id: string) => setPick({ whole: parts!.whole.id, part: chosen === id ? null : id });
  return <section ref={section} className="work-statistics-section" aria-labelledby="work-statistics-heading">
    <div className="work-statistics-head">
      <Text render={<h2 />} variant="headline" id="work-statistics-heading">Statistics</Text>
      {chosen && <Button variant="ghost" size="sm" onClick={() => setPick(null)}>All parts</Button>}
    </div>
    {parts && <Text variant="body-sm" emphasis="muted" className="work-statistics-part">{litPart ? 'Part ' + litPart.number + ' · ' + litPart.title + (litPart.id === chosen ? ', chosen' : '') : 'All ' + plural(timelineParts.length, 'part')}</Text>}
    <div className="statistics-layout">
      <div className="statistics-main">{timeline && <Timeline timeline={timeline} sessions={allSessions} live={live} parts={timelineParts} lit={lit} chosen={chosen} onPoint={setPointed} onChoose={choose} />}</div>
      <Rail statistics={statistics} own={one} sessions={sessions} line={line} activeMs={activeMs} live={live} />
    </div>
  </section>;
}
