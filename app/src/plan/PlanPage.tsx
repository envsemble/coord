import { Fragment, useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { Alert, Button, Link, Text } from '@envsemble/envui';
import { EmptyState } from '../ui/EmptyState';
import { noDesign, stepCounts } from '@envsemble/coord/planning/ledger';
import type { Document, LedgerStep, ProjectWork, Snapshot, Target, Work, WorkSession } from '../types';
import { defaultDocument, planDocument, shownSteps, stepPhase } from './work';
import { slateTarget, workStatisticsTarget, workTarget } from '../navigation/targets';
import { absoluteDate, plural, relativeDate, shortDate, wholeNumber, workNumber } from '../ui/format';
import { statusOf, type StatusLook } from './status';
import { StatusBadge } from '../ui/badges';
import { DiagramLink, Reader, revealHeading, useReferences } from '../reader/Reader';
import { LedgerSteps } from './LedgerProgress';
import { continuation, handoffs } from './handoffs';
import { ContinuedIn, HandoffEntries, type OpenHandoff } from './HandoffLinks';
import { WorkStatisticsSummary } from '../statistics/WorkStatisticsSummary';
import { SessionsList, StateNote, useWorkSessions } from './WorkSessions';
import { TargetLink, useWindow, useWindowActions } from '../window/windowContext';
import { Trail } from '../ui/Trail';
import { Hint } from '../ui/Hint';
import { Page } from '../ui/Page';
import { TagList } from './TagList';
import { slateAsks, type SlateAsk } from './shelf';
import { workParts, type Parts } from './parts';
import { NextPart, PartsStrip } from './PartsStrip';
import { WorkShelf } from './WorkShelf';
import { usePlanSeen, type PlanChanges } from '../seen/usePlanSeen';

type WorkTarget = Extract<Target, { kind: 'work' }>;

function AsideSection({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) {
  return <section className="plan-aside-section">
    <Text render={<h2 />} variant="title" className="plan-aside-heading">{title}{note && <span className="plan-aside-note"> · {note}</span>}</Text>
    {children}
  </section>;
}

/**
 * Mark an element while it is taller than its box (`data-scrolls`), so its styles can keep its
 * scrolling to itself only when it has something to scroll.
 */
function useScrollsMark<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const mark = () => element.toggleAttribute('data-scrolls', element.scrollHeight > element.clientHeight + 1);
    const observer = new ResizeObserver(mark);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    // Children that come later (a section that appears) are observed as they come.
    const added = new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) observer.observe(node);
      mark();
    });
    added.observe(element, { childList: true });
    mark();
    return () => { observer.disconnect(); added.disconnect(); };
  }, []);
  return ref;
}

/**
 * The side column: first what there is to open (the work's slates and diagrams), then its progress,
 * its sessions and its headline statistics, with the way to all of them and the timeline. It stays
 * where it is while the page scrolls, and scrolls on its own; in one column, what there is to open
 * comes before the plan and the rest after it.
 */
function PlanAside({ work, snapshot, found, listed, sessions, asks, finished }: {
  work: Work; snapshot: Snapshot; found: string | null; listed: ProjectWork | undefined; sessions: WorkSession[]; asks: SlateAsk[];
  /** Ledger steps finished since the user last read the plan, by title. */
  finished?: ReadonlySet<string>;
}) {
  const issues = snapshot.issues.filter(issue => issue.workId === work.id);
  const progress = work.progress;
  const statistics = work.statistics;
  const reported = Boolean(statistics && statistics.reports > 0);
  const column = useScrollsMark<HTMLDivElement>();
  // Handoffs: the work this plan continues opens its ledger, the work continuing it ends it.
  const { projectId, go } = useWindow();
  const links = handoffs(work, projectId);
  const openHandoff: OpenHandoff = to => go({ projectId: to.projectId, target: workTarget(to.work) });
  const before = links.continues.length > 0 ? <HandoffEntries items={links.continues} kind="continues" open={openHandoff} /> : null;
  const after = links.continuedIn.length > 0 ? <HandoffEntries items={links.continuedIn} kind="continuedIn" open={openHandoff} /> : null;
  const handoffList = (before || after) && <ol className="ledger-steps ledger-handoffs">{before}{after}</ol>;
  return <div ref={column} className="plan-side">
    <WorkShelf work={work} asks={asks} />
    <aside className="plan-aside" aria-label="About this work">
    {issues.length > 0 && <Alert tone={issues.some(issue => issue.level === 'error') ? 'danger' : 'warning'}>{issues.map((issue, index) => <p key={index}>{issue.message}</p>)}</Alert>}
    {progress && <AsideSection title="Progress" note={progress.updated && <Hint content={absoluteDate(progress.updated)}><span>{relativeDate(progress.updated)}</span></Hint>}>
      {progress.blocked && <Alert tone="danger" className="plan-aside-blocked" title="Blocked">{progress.blocked}</Alert>}
      <LedgerSteps steps={shownSteps(work)} found={found} before={before} after={after} finished={finished} />
    </AsideSection>}
    {!progress && handoffList && <AsideSection title="Handoffs">{handoffList}</AsideSection>}
    {sessions.length > 0 && <AsideSection title="Sessions"><SessionsList sessions={sessions} /></AsideSection>}
    {(reported || sessions.length > 0) && <AsideSection title="Statistics" note={statistics?.lastReport && <Hint content={absoluteDate(statistics.lastReport)}><span>reported {relativeDate(statistics.lastReport)}</span></Hint>}>
      {statistics && reported && <WorkStatisticsSummary statistics={statistics} totals={listed?.statistics} />}
      <TargetLink target={workStatisticsTarget(work.id)} className="plan-aside-statistics-link">All statistics and the timeline</TargetLink>
    </AsideSection>}
    </aside>
  </div>;
}

/**
 * The status line under a plan's title: its status and what its state says it is for (what the user
 * is to do, what it waits on, why it is blocked), with since when; without a note, one fact, muted:
 * the steps done of work under way, the planning step of a draft, when closed work ended; and whether
 * it is archived. Work that is in other projects than the one that keeps it names them. A slate that
 * asks for the user (the state's `slate`, or a `page.json` from before slates) follows the note, as
 * a link that opens it, named by its title; what it asks is in the link's hint, and follows the
 * link only when the state has no note of its own (a `page.json` asking on work that declares no state).
 */
function StatusLine({ work, status, projects, asks }: { work: Work; status: StatusLook; projects?: ProjectWork['projects']; asks: SlateAsk[] }) {
  const steps = shownSteps(work);
  const counts = steps.length ? stepCounts(steps) : null;
  const planning = (state: LedgerStep['status']) => steps.find(step => stepPhase(step) === 'planning' && step.status === state);
  const ended = work.completed ?? work.updated;
  const { projectId, go } = useWindow();
  const { open } = useWindowActions();
  const closed = status.key === 'complete' || status.key === 'partial' || status.key === 'superseded' || status.key === 'abandoned';
  const continued = continuation(closed, work, projectId);
  const state = work.state ?? null;
  const note = state?.note ?? (status.key === 'blocked' ? work.progress?.blocked ?? null : null);
  let fact: ReactNode = null;
  switch (status.key) {
    case 'working': case 'nostate': fact = counts && counts.done + ' of ' + counts.total + ' steps'; break;
    case 'draft': case 'planning': fact = (planning('doing') ?? planning('todo'))?.title; break;
    case 'complete': case 'partial': case 'superseded': case 'abandoned': fact = ended && <Hint content={absoluteDate(ended)}><span>{shortDate(ended)}</span></Hint>; break;
  }
  return <div className="work-status" data-status={status.key}>
    <StatusBadge status={status} />
    {note ? <span className="work-status-note"><StateNote note={note} /></span> : fact && <span className="work-status-fact">{fact}</span>}
    {asks.map(ask => <Fragment key={ask.folder}>
      <span className="work-status-slate"><DiagramLink slate hint={['Slate · ' + ask.name, 'Needs you: ' + ask.text]} onOpen={() => open(slateTarget(ask.folder))}>{ask.title}</DiagramLink></span>
      {!note && <span className="work-status-ask">{ask.text}</span>}
    </Fragment>)}
    {state?.since && <Hint content={'Since ' + absoluteDate(state.since)}><span className="work-status-fact">{relativeDate(state.since)}</span></Hint>}
    {continued.length > 0 && <span className="work-status-fact"><ContinuedIn items={continued} open={to => go({ projectId: to.projectId, target: workTarget(to.work) })} /></span>}
    {projects && projects.length > 0 && <Hint content="The projects this work is in"><span className="work-status-fact">in {projects.map(project => project.projectName).join(', ')}</span></Hint>}
    {work.location === 'archived' && <span className="work-status-fact">archived</span>}
  </div>;
}

/**
 * A work item: its plan (or, without one, its README or first document). The breadcrumb names its
 * project and number; then the title, under it the status line with whose turn it is and what for (with
 * the slate it asks the person to open), and the plan's summary. A work item of several parts is
 * titled as the whole, with its parts in a strip under the title, the open one selected, and the
 * open part's summary and status line under them; the end of its plan offers the next part. Beside
 * the plan, what there is to open (its slates and diagrams), then its progress, sessions and
 * statistics.
 */
export function PlanPage({ work, snapshot, target }: { work: Work; snapshot: Snapshot; target: WorkTarget }) {
  const { listed } = useWindow();
  const plan = planDocument(work);
  const reading: Document | undefined = defaultDocument(work);
  const status = statusOf(work);
  const listing = listed(work.id), summary = listing?.summary;
  const references = useReferences(reading, work.id, reading?.format === 'markdown');
  // The plan's sessions, read again as its folder changes.
  const sessions = useWorkSessions(work.id, '');
  const asks = slateAsks(work, snapshot);
  const parts = workParts(work, snapshot);
  const readsPlan = reading === plan && reading?.format === 'markdown';
  const changes = usePlanSeen(work, snapshot, readsPlan);
  return <Page className="work-page" breadcrumbs={<Trail work={work.id} items={[{ label: workNumber(work.id) }]} />}
    title={parts ? parts.whole.title : work.title} meta={parts && <span className="work-number">{wholeNumber(work.id)} · {plural(parts.parts.length, 'part')}</span>} toolbar={<StatusLine work={work} status={status} projects={listing?.projects} asks={asks} />}
    description={parts ? <PartHead parts={parts} work={work} summary={summary} /> : summary}>
    <div className="work-layout">
      {listing?.tags?.length ? <div className="work-header"><TagList tags={listing.tags} className="work-tags" /></div> : null}
      <div className="work-main">
        {changes && <ChangesNote changes={changes} sections={readsPlan} />}
        {reading ? <div id="plan-reading"><Reader key={reading.path} file={reading} snapshot={snapshot} anchor={target.anchor ?? null} references={references} hideTitle={work.title} plan={reading === plan}
          sections={changes && readsPlan ? { changed: changes.sections, onDigests: changes.onDigests } : undefined}
          empty={reading === plan && (work.design === noDesign ? 'No plan text: this work is tracked by its steps.' : 'The plan has no text yet.')} /></div>
          : <EmptyState className="page-empty" title="Nothing to read here" description="This work item has no plan." />}
        {parts && <NextPart parts={parts} />}
      </div>
      <PlanAside work={work} snapshot={snapshot} found={target.step ?? null} listed={listing} sessions={sessions?.sessions ?? []} asks={asks} finished={changes?.steps} />
    </div>
  </Page>;
}

/**
 * Over the plan, while something in it changed since the user last read it: how many sections
 * changed or were added (their headings marked in the margin) and steps finished (marked in
 * Progress), each a link to the first of them, since when, and a way to take it all as read.
 */
function ChangesNote({ changes, sections: drawn }: { changes: PlanChanges; sections: boolean }) {
  const marked = drawn ? [...changes.sections] : [];
  const changed = marked.filter(([, how]) => how === 'changed').length, added = marked.length - changed, steps = changes.steps.size;
  if (!marked.length && !steps) return null;
  const sections = [changed > 0 && plural(changed, 'section') + ' changed', added > 0 && (changed ? added : plural(added, 'section')) + ' added'].filter(Boolean).join(', ');
  const toSections = (event: MouseEvent) => { event.preventDefault(); revealHeading(document.getElementById('plan-reading'), marked[0][0]); };
  const toSteps = (event: MouseEvent) => { event.preventDefault(); document.querySelector('.ledger-step[data-finished]')?.scrollIntoView({ block: 'nearest' }); };
  return <Text render={<p />} variant="body-sm" emphasis="muted" className="plan-changes">
    <span className="plan-changes-mark" aria-hidden="true" />
    <span className="plan-changes-text">
      {sections && <Link href="#" onClick={toSections}>{sections}</Link>}{sections && steps > 0 && ' and '}{steps > 0 && <Link href="#" onClick={toSteps}>{plural(steps, 'step')} finished</Link>}
      {' '}since you last read it{changes.read && <Hint content={absoluteDate(changes.read)}><span>, {relativeDate(changes.read)}</span></Hint>}.
    </span>
    <Button variant="ghost" size="sm" className="plan-changes-clear" onClick={changes.markRead}>Mark as read</Button>
  </Text>;
}

/**
 * Under the title of a work item of several parts: its parts, then the open part's heading ("Part 2 ·
 * Refund to the original payment method"), so the part read is named on the page and not only in its
 * node, and its summary.
 */
function PartHead({ parts, work, summary }: { parts: Parts; work: Work; summary: string | null | undefined }) {
  return <div className="work-part-head">
    <PartsStrip parts={parts} />
    <div className="work-part-intro">
      <Text render={<h2 />} variant="title" className="work-part-title"><span className="work-part-number">Part {parts.parts[parts.open].number} · </span>{work.title}</Text>
      {summary && <Text render={<p />} variant="body-sm" emphasis="muted" className="work-part-summary">{summary}</Text>}
    </div>
  </div>;
}
