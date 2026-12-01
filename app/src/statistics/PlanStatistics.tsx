// A plan's statistics, at the end of its page, below its plan, side column and shelf: its timeline
// (one lane per session and subagent with its working stretches and its waits for the person,
// parallel work one lane above another, now marked, to zoom and move along) beside a side rail of its
// headline figures and its agent time and tokens by model and reasoning effort. The timeline is also
// a table, folded, for screen readers. A work item of several parts has one: every part's agents in
// one timeline and its figures for all of them, or for one part picked.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Button, Disclosure, Menu, SegmentedControl, Table, Text } from '@envsemble/envui';
import { IconApps } from '@envsemble/envui/icons/Apps';
import { IconChevronRight } from '@envsemble/envui/icons/ChevronRight';
import { IconExpandMore } from '@envsemble/envui/icons/ExpandMore';
import { IconUnfoldMore } from '@envsemble/envui/icons/UnfoldMore';
import type { Work, WorkSession, WorkStatistics, WorkTimeline } from '../types';
import { aiModel, withEffort } from '../ui/aiModels';
import { ModelName } from '../ui/ModelName';
import { orderModels } from '../ui/modelColours';
import { absoluteDate, compactNumber, duration, plural, wholeNumber } from '../ui/format';
import { StatsCard } from '../ui/statistics';
import { useWindow } from '../window/windowContext';
import { sessionTitle, usePartsTimelines } from '../plan/WorkSessions';
import { AgentTime, measuredSection, shortId, useHostNow } from '../plan/LiveAgentTime';
import { liveActiveMs, liveAgentMs, type LiveActivity } from '../plan/agentTime';
import { harnessNames, panView, roughDuration, timelineLine, timelineSpan, timelineTicks, zoomView, type TimeView } from '../plan/sessions';
import { workParts, type Parts } from '../plan/parts';
import { activeFromTimeline, combineSessions, combineStatistics, combineTimelines, stageSpans } from '../plan/combine';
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

type Zoom = 'all' | 'week' | 'day';
type Lane = WorkTimeline['lanes'][number];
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
/** The time a lane worked, added up. */
const laneWork = (lane: Lane) => lane.working.reduce((total, [from, to]) => total + Math.max(0, Date.parse(to) - Date.parse(from)), 0);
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
    rows.push({ lane: { ...lane, subagent: '*', model: null, effort: null, working: opened ? [] : run.flatMap(item => item.working), waiting: opened ? [] : run.flatMap(item => item.waiting) }, folded: run, open: opened });
    if (opened) rows.push(...run.map(item => ({ lane: item })));
    index = end;
  }
  return rows;
}
const stretchLabels = { working: 'Working', waiting: 'Waiting for you' } as const;
/** A stretch under the pointer, and where the pointer is in the chart. */
interface Tip { row: Row; kind: 'working' | 'waiting'; from: string; to: string; x: number; y: number }

/**
 * The plan's timeline: a lane per session and subagent (subagents under their session; many of them
 * under a row that folds them into it and opens them), each working stretch and wait for the person on one scale of
 * time up to now; where lanes overlap, agents worked in parallel. Shift and the mouse wheel zoom around
 * the pointer and dragging moves along time, as the arrow keys do on the focused chart; the presets
 * show all of it or its last week or day. Each stretch says on hover what it was, when, how long and
 * which model.
 */
function Timeline({ timeline, sessions, live }: { timeline: WorkTimeline; sessions: WorkSession[]; live: LiveActivity | null }) {
  const [preset, setPreset] = useState<Zoom | null>('all');
  const [view, setView] = useState<TimeView | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const chart = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; view: TimeView } | null>(null);
  const rows = useMemo(() => chartRows(timeline.lanes, open), [timeline, open]);
  const fold = (session: string, now: boolean) => setOpen(was => { const next = new Set(was); if (now) next.add(session); else next.delete(session); return next; });
  // Now moves along while agents work.
  const now = useHostNow(live);
  const whole = timelineSpan(timeline, now, 'all', live !== null);
  const { start, end } = preset ? timelineSpan(timeline, now, preset, live !== null) : view ?? whole;
  const span = end - start;
  const show = (next: TimeView) => { setPreset(null); setView(next); };
  /** The tracks' left edge and width on screen, where time is drawn. */
  const track = () => chart.current?.querySelector('.timeline-track')?.getBoundingClientRect() ?? null;
  // Shift and the wheel zoom around the pointer (Chromium turns a shifted wheel sideways).
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!event.shiftKey) return;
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
    const step = span / 10, middle = start + span / 2;
    const moves: Record<string, () => TimeView> = {
      ArrowLeft: () => panView({ start, end }, -step, whole), ArrowRight: () => panView({ start, end }, step, whole),
      ArrowUp: () => zoomView({ start, end }, 0.8, middle, whole), '+': () => zoomView({ start, end }, 0.8, middle, whole), '=': () => zoomView({ start, end }, 0.8, middle, whole),
      ArrowDown: () => zoomView({ start, end }, 1.25, middle, whole), '-': () => zoomView({ start, end }, 1.25, middle, whole),
    };
    if (event.key === 'Home') { event.preventDefault(); setPreset('all'); return; }
    const move = moves[event.key];
    if (move) { event.preventDefault(); show(move()); }
  };
  const down = (event: PointerEvent) => {
    // A button in the chart (folding subagents) takes its own click.
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    drag.current = { x: event.clientX, view: { start, end } };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    const box = track();
    if (drag.current && box) {
      setTip(null);
      const from = drag.current.view;
      show(panView(from, -(event.clientX - drag.current.x) / box.width * (from.end - from.start), whole));
      return;
    }
    const bar = (event.target as HTMLElement).closest<HTMLElement>('.timeline-bar');
    const own = chart.current?.getBoundingClientRect();
    if (!bar || !own) { setTip(null); return; }
    const row = rows[Number(bar.dataset.row)], kind = bar.dataset.kind as Tip['kind'];
    const [from, to] = row.lane[kind][Number(bar.dataset.index)];
    setTip({ row, kind, from, to, x: event.clientX - own.left, y: event.clientY - own.top });
  };
  const up = () => { drag.current = null; };
  const place = (from: string, to: string) => {
    const a = Math.max(start, Date.parse(from)), b = Math.min(end, Date.parse(to));
    return b > a ? { left: (a - start) / span * 100 + '%', width: (b - a) / span * 100 + '%' } : null;
  };
  const ticks = timelineTicks(start, end);
  const working = timeline.lanes.reduce((sum, lane) => sum + laneWork(lane), 0);
  const summary = plural(timeline.lanes.length, 'lane') + ', ' + duration(working) + ' of work' + (timeline.waitedMs ? ', ' + duration(timeline.waitedMs) + ' waiting for you' : '') + ', shown from ' + absoluteDate(new Date(start).toISOString()) + ' to ' + absoluteDate(new Date(end).toISOString()) + '.';
  const stretches = timeline.lanes.flatMap(lane => [...lane.working.map(([from, to]) => ({ lane, kind: 'Working', from, to })), ...lane.waiting.map(([from, to]) => ({ lane, kind: 'Waiting for you', from, to }))]).sort((a, b) => a.from.localeCompare(b.from));
  const name = (row: Row) => {
    const { lane } = row;
    if (row.folded) return <Button variant="ghost" size="sm" className="timeline-fold" start={row.open ? <IconExpandMore /> : <IconChevronRight />} aria-expanded={row.open}
      aria-label={plural(row.folded.length, 'subagent') + ' of ' + sessionName(lane.session, sessions)} onClick={() => fold(lane.session, !row.open)}>{plural(row.folded.length, 'subagent')}</Button>;
    return lane.model ? <ModelName model={lane.model} effort={lane.effort} detail={rowDetail(row, sessions)} /> : laneName(lane, sessions);
  };
  return <Section title="Timeline" note={<SegmentedControl aria-label="Timeline span" size="sm" value={preset ?? ''} onValueChange={value => setPreset(value as Zoom)}
    items={[{ value: 'all', label: 'All' }, { value: 'week', label: 'Last week' }, { value: 'day', label: 'Last day' }]} />}>
    {timeline.lanes.length ? <>
      <div ref={chart} className="timeline" role="group" aria-roledescription="timeline" aria-label={summary} aria-describedby="timeline-help" tabIndex={0}
        onKeyDown={keys} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (!drag.current) setTip(null); }}>
        <div className="timeline-axis" aria-hidden="true">{ticks.map(tick => <span key={tick.at} className="timeline-tick" style={{ left: (tick.at - start) / span * 100 + '%' }}>{tick.label}</span>)}</div>
        {rows.map((row, index) => <div key={row.lane.session + '/' + (row.lane.subagent ?? '')} className="timeline-lane" data-subagent={row.lane.subagent ? '' : undefined} data-folded={row.folded ? '' : undefined}
          aria-hidden={row.folded ? undefined : true}>
          <span className="timeline-lane-name" title={row.folded ? undefined : rowDetail(row, sessions)}>{name(row)}</span>
          <div className="timeline-track" aria-hidden="true">
            {(['waiting', 'working'] as const).map(kind => row.lane[kind].map(([from, to], at) => { const style = place(from, to); return style && <span key={kind + at} className="timeline-bar" data-kind={kind} data-row={index} data-index={at} style={style} />; }))}
          </div>
        </div>)}
        {end >= now - 1000 && <span className="timeline-now" aria-hidden="true" />}
        {tip && <div className="timeline-tip" role="tooltip" data-flip={tip.x > (chart.current?.clientWidth ?? 0) - 320 ? '' : undefined} style={{ left: tip.x, top: tip.y }}>
          <strong>{stretchLabels[tip.kind]}</strong>
          <span>{absoluteDate(tip.from)} – {absoluteDate(tip.to)} · {duration(Math.max(0, Date.parse(tip.to) - Date.parse(tip.from)))}</span>
          <span className="muted">{rowDetail(tip.row, sessions)}</span>
        </div>}
      </div>
      <p id="timeline-help" className="timeline-legend muted"><span className="timeline-key" data-kind="working" /> working <span className="timeline-key" data-kind="waiting" /> waiting for you <span className="timeline-key" data-kind="now" /> now · Shift and the wheel zoom, dragging moves; on the focused chart the arrow keys move and zoom, Home shows all</p>
      <Disclosure title="The timeline as a table">
        <Table.Root className="plan-statistics-table" aria-label="Timeline">
          <Table.Head><Table.Row><Table.HeaderCell>Model</Table.HeaderCell><Table.HeaderCell>Session or subagent</Table.HeaderCell><Table.HeaderCell>What</Table.HeaderCell><Table.HeaderCell>From</Table.HeaderCell><Table.HeaderCell>To</Table.HeaderCell><Table.HeaderCell numeric>Length</Table.HeaderCell></Table.Row></Table.Head>
          <Table.Body>{stretches.map((stretch, index) => <Table.Row key={index}>
            <Table.Cell>{stretch.lane.model ? <ModelName model={stretch.lane.model} effort={stretch.lane.effort} /> : laneName(stretch.lane, sessions)}</Table.Cell><Table.Cell>{rowDetail({ lane: stretch.lane }, sessions).split(' · ')[0]}</Table.Cell><Table.Cell>{stretch.kind}</Table.Cell>
            <Table.Cell>{absoluteDate(stretch.from)}</Table.Cell><Table.Cell>{absoluteDate(stretch.to)}</Table.Cell>
            <Table.Cell numeric>{duration(Math.max(0, Date.parse(stretch.to) - Date.parse(stretch.from)))}</Table.Cell>
          </Table.Row>)}</Table.Body>
        </Table.Root>
      </Disclosure>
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

/** The part picker, drawn as the hub's project picker: all the parts, or one, each by its number, with its time and tokens. */
function PartPicker({ parts, chosen, choose }: { parts: Parts; chosen: string | null; choose(id: string | null): void }) {
  const known = parts.parts.flatMap(part => part.work ? [{ ...part, work: part.work }] : []);
  const picked = known.find(part => part.id === chosen);
  const facts = (statistics: WorkStatistics | null | undefined) => statistics?.reports ? duration(statistics.agentMs) + (statistics.tokens !== null ? ' · ' + compactNumber(statistics.tokens) + ' tokens' : '') : 'No reports yet';
  const all = combineStatistics(known.map(part => part.work.statistics));
  return <Menu.Root aria-label="Part" align="end"
    trigger={<Button variant="secondary" size="sm" className="statistics-part" start={picked ? <span className="part-avatar" aria-hidden="true">{picked.number}</span> : undefined} end={<IconUnfoldMore />} aria-label={'Part: ' + (picked ? 'Part ' + picked.number : 'All parts')}>
      <span className="hub-project-label">{picked ? 'Part ' + picked.number : 'All parts'}</span>
    </Button>}>
    <Menu.Group label={'Parts of ' + wholeNumber(parts.whole.id)}>
      <Menu.Item className="project-menu-choice" aria-current={picked ? undefined : 'true'} start={<span className="project-avatar project-avatar-all" aria-hidden="true"><IconApps /></span>}
        description={plural(known.length, 'part') + ' · ' + facts(all)} onClick={() => choose(null)}>All parts</Menu.Item>
      {known.map(part => <Menu.Item key={part.id} className="project-menu-choice" aria-current={picked?.id === part.id ? 'true' : undefined} start={<span className="part-avatar" aria-hidden="true">{part.number}</span>}
        description={facts(part.work.statistics)} onClick={() => choose(part.id)}>{part.work.title}</Menu.Item>)}
    </Menu.Group>
  </Menu.Root>;
}

/**
 * A plan's statistics, the last section of its page: under its heading (with, for a work item of
 * several parts, the part picker at its end: all of them at first, or a part picked like a project on
 * the hub, the timeline, figures and models then that part's alone), the timeline beside the side
 * rail. `sessionLists`: each work item's sessions, as the page has read them. `reveal`: the page was
 * opened at its statistics, which come into view.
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
  const shown = chosen ? all.filter(item => item.id === chosen) : all;
  const timelines = usePartsTimelines(ids, '');
  const section = useRef<HTMLElement>(null);
  useEffect(() => { if (reveal) section.current?.scrollIntoView({ block: 'start' }); }, []);
  const at = (item: Work) => ids.indexOf(item.id);
  const sessions = useMemo(() => sessionLists ? combineSessions(shown.map(item => sessionLists[at(item)])) : [], [sessionLists, chosen]);
  // Put together on each render: the parts' dates, and now, go into it.
  const read = timelines && shown.map(item => timelines[at(item)]).filter((item): item is WorkTimeline => item !== null);
  const timeline = read?.length ? combineTimelines(read, stageSpans(shown), shown.length === 1) : null;
  const one = shown.length === 1 ? shown[0] : null;
  const statistics = (one ? one.statistics : combineStatistics(shown.map(item => item.statistics))) ?? null;
  // Several parts: counted across them from the timeline, unknown until it is read.
  const activeMs = one ? undefined : timeline ? activeFromTimeline(timeline, statistics?.unmergedMs ?? 0) : null;
  const picked = chosen ? parts?.parts.find(part => part.id === chosen) : null;
  return <section ref={section} className="work-statistics-section" aria-labelledby="work-statistics-heading">
    <div className="work-statistics-head">
      <Text render={<h2 />} variant="headline" id="work-statistics-heading">Statistics</Text>
      {parts && <PartPicker parts={parts} chosen={chosen} choose={part => setPick({ whole: parts.whole.id, part })} />}
    </div>
    {picked?.work && <Text variant="body-sm" emphasis="muted" className="work-statistics-part">Part {picked.number} · {picked.work.title}</Text>}
    <div className="statistics-layout">
      <div className="statistics-main">{timeline && <Timeline key={chosen ?? ''} timeline={timeline} sessions={sessions} live={live} />}</div>
      <Rail statistics={statistics} own={one} sessions={sessions} line={one ? timelineLine(timeline, one) : timeline && timelineLine(timeline, parts?.whole ?? work)} activeMs={activeMs} live={live} />
    </div>
  </section>;
}
