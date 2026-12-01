import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Alert, Button, Disclosure, Link, Text } from '@envsemble/envui';
import { EmptyState } from '../ui/EmptyState';
import { noDesign, stepCounts, stepSummary } from '@envsemble/coord/planning/ledger';
import type { Document, LedgerStep, ProjectWork, Snapshot, Target, Work, WorkSession } from '../types';
import { defaultDocument, planDocument, shownSteps, stepPhase } from './work';
import { slateTarget, workTarget } from '../navigation/targets';
import { absoluteDate, plural, relativeDate, shortDate, wholeNumber } from '../ui/format';
import { statusOf, type StatusLook } from './status';
import { SeenMark, StatusBadge, StatusIcon } from '../ui/badges';
import { DiagramLink, Reader, revealHeading, useReferences } from '../reader/Reader';
import { LedgerSteps, StepBar } from './LedgerProgress';
import { continuation, handoffs } from './handoffs';
import { ContinuedIn, HandoffEntries, type OpenHandoff } from './HandoffLinks';
import { SessionsList, StateNote, usePartsSessions } from './WorkSessions';
import { TargetLink, useWindow, useWindowActions } from '../window/windowContext';
import { Trail } from '../ui/Trail';
import { Hint } from '../ui/Hint';
import { Page } from '../ui/Page';
import { TagList } from './TagList';
import { slateAsks, type SlateAsk } from './shelf';
import { leadPart, unfoldedParts, workParts, type Part, type Parts } from './parts';
import { combineSessions } from './combine';
import { WorkShelf } from './WorkShelf';
import { usePlanSeen, type PlanChanges } from '../seen/usePlanSeen';
import { scrollParent, useStickyColumn } from '../ui/stickyColumn';

// The statistics, with their timeline, load as they are needed.
const WorkStatistics = lazy(() => import('../statistics/PlanStatistics').then(module => ({ default: module.WorkStatistics })));
import { openedPatch, workMark, workSubject } from '../seen/marks';
import { rememberWork, useSeenRecord } from '../seen/seenStore';

type WorkTarget = Extract<Target, { kind: 'work' }>;

function AsideSection({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) {
  return <section className="plan-aside-section">
    <Text render={<h2 />} variant="title" className="plan-aside-heading">{title}{note && <span className="plan-aside-note"> · {note}</span>}</Text>
    {children}
  </section>;
}

/** What the side column shows of a work item of several parts: its parts, those unfolded now, and how to fold or unfold one. */
interface PartsAside { parts: Parts; open: ReadonlySet<string>; toggle(id: string, now: boolean): void }

/**
 * The side column: the work's progress and its sessions (its statistics are at the end of the page).
 * It stays in view while the page scrolls, with no scrollbar of its own (useStickyColumn); in one
 * column, it comes after the plan. For a work item of several parts, all of them: one Progress (a bar
 * for the whole, cut into its parts, then each part's ledger, folding) and one Sessions.
 */
function PlanAside({ work, works, snapshot, found, sessions, finished, partsAside }: {
  work: Work; works: Work[]; snapshot: Snapshot; found: string | null; sessions: WorkSession[];
  /** Ledger steps finished since the user last read the plan of `work`, by title. */
  finished?: ReadonlySet<string>;
  partsAside: PartsAside | null;
}) {
  const ids = new Set(works.map(item => item.id));
  const issues = snapshot.issues.filter(issue => issue.workId !== undefined && ids.has(issue.workId));
  const column = useStickyColumn<HTMLDivElement>();
  const progressed = works.filter(item => item.progress);
  const updated = progressed.map(item => item.progress!.updated).filter((time): time is string => Boolean(time)).sort().at(-1);
  return <div ref={column} className="plan-side">
    <aside className="plan-aside" aria-label="About this work">
    {issues.length > 0 && <Alert tone={issues.some(issue => issue.level === 'error') ? 'danger' : 'warning'}>{issues.map((issue, index) => <p key={index}>{issue.message}</p>)}</Alert>}
    {(progressed.length > 0 || partsAside) && <AsideSection title="Progress" note={updated && <Hint content={absoluteDate(updated)}><span>{relativeDate(updated)}</span></Hint>}>
      {partsAside ? <PartsProgress partsAside={partsAside} work={work} found={found} finished={finished} />
        : <WorkLedger work={work} found={found} finished={finished} />}
    </AsideSection>}
    {!progressed.length && !partsAside && <Handoffs work={work} />}
    {sessions.length > 0 && <AsideSection title="Sessions"><SessionsList sessions={sessions} /></AsideSection>}
    </aside>
  </div>;
}

/** A work item's handoffs: the work it continues opens its ledger, the work continuing it ends it. */
function useHandoffs(work: Work) {
  const { projectId, go } = useWindow();
  const links = handoffs(work, projectId);
  const openHandoff: OpenHandoff = to => go({ projectId: to.projectId, target: workTarget(to.work) });
  return {
    before: links.continues.length > 0 ? <HandoffEntries items={links.continues} kind="continues" open={openHandoff} /> : null,
    after: links.continuedIn.length > 0 ? <HandoffEntries items={links.continuedIn} kind="continuedIn" open={openHandoff} /> : null,
  };
}

/** Work without a ledger: only its handoffs. */
function Handoffs({ work }: { work: Work }) {
  const { before, after } = useHandoffs(work);
  if (!before && !after) return null;
  return <AsideSection title="Handoffs"><ol className="ledger-steps ledger-handoffs">{before}{after}</ol></AsideSection>;
}

/** A work item's ledger: why it is blocked, then its steps, the handoffs around them; `bare` without its bar and count, as a part's. */
function WorkLedger({ work, found, finished, bare = false }: { work: Work; found: string | null; finished?: ReadonlySet<string>; bare?: boolean }) {
  const { before, after } = useHandoffs(work);
  return <>
    {work.progress?.blocked && <Alert tone="danger" className="plan-aside-blocked" title="Blocked">{work.progress.blocked}</Alert>}
    <LedgerSteps steps={shownSteps(work)} found={found} before={before} after={after} finished={finished} bare={bare} />
  </>;
}

/** A part's steps done of all, and the planning steps among them, as the bars count them. */
function partCounts(work: Work) {
  const steps = shownSteps(work);
  return { counts: stepCounts(steps), planning: stepCounts(steps.filter(step => stepPhase(step) === 'planning')) };
}

/**
 * Progress for a work item of several parts: one bar for the whole, cut into its parts (each as long
 * as its steps are many, filled as far as they are done), with the steps done of all; then each
 * part's ledger, one under another, folding: the list of the parts, each with its status, title and
 * steps, and a part not opened yet marked New. A part unfolded here is read in the plan beside it;
 * folded, it leaves the plan.
 */
function PartsProgress({ partsAside: { parts, open, toggle }, work, found, finished }: { partsAside: PartsAside; work: Work; found: string | null; finished?: ReadonlySet<string> }) {
  const { projectId } = useWindow();
  const record = useSeenRecord(projectId);
  const known = parts.parts.filter((part): part is Part & { work: Work } => Boolean(part.work));
  const total = stepCounts(known.flatMap(part => shownSteps(part.work)));
  return <div className="ledger-progress">
    <span className="parts-bar" role="progressbar" aria-label="Ledger progress" aria-valuetext={stepSummary(total)} aria-valuemin={0} aria-valuemax={total.total} aria-valuenow={total.done}>
      {known.map(part => { const { counts, planning } = partCounts(part.work); return <span key={part.id} className="parts-bar-part" style={{ flexGrow: Math.max(1, counts.total) }}><StepBar counts={counts} planning={planning} compact /></span>; })}
    </span>
    <p className="ledger-progress-summary">{stepSummary(total)}</p>
    <div className="part-ledgers">
      {known.map(part => {
        const { counts } = partCounts(part.work), opened = part.work.id === work.id;
        const fresh = record !== undefined && !open.has(part.id) && workMark(record, workSubject(part.work)) === 'new';
        return <Disclosure key={part.id} className="part-ledger" open={open.has(part.id)} onOpenChange={now => toggle(part.id, now)} title={<span className="part-ledger-title">
          <StatusIcon status={statusOf(part.work)} />
          <span className="part-ledger-name">{part.number}. {part.work.title}</span>
          {fresh ? <SeenMark mark="new" /> : counts.total > 0 && <span className="part-ledger-count">{counts.done}/{counts.total}</span>}
        </span>}>
          <WorkLedger work={part.work} found={opened ? found : null} finished={opened ? finished : undefined} bare />
        </Disclosure>;
      })}
    </div>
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
 * For a work item of several parts, it speaks for the part that needs the person most (`work`), named
 * (`part`), and counts every part's steps (`allSteps`).
 */
function StatusLine({ work, status, projects, asks, part, allSteps }: { work: Work; status: StatusLook; projects?: ProjectWork['projects']; asks: SlateAsk[]; part?: string; allSteps?: LedgerStep[] }) {
  const own = shownSteps(work), steps = allSteps ?? own;
  const counts = steps.length ? stepCounts(steps) : null;
  const planning = (state: LedgerStep['status']) => own.find(step => stepPhase(step) === 'planning' && step.status === state);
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
    {part && note && <span className="work-status-part">{part}</span>}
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
 * the slate it asks the person to open), and the plan's summary. Beside the plan, its progress and
 * sessions, and beside them, in a column of their own, what there is to open (its slates and
 * diagrams), which goes over the plan where the page is narrower. Below all three, its statistics:
 * the timeline beside a rail of the figures (opened at its statistics, the page starts there).
 *
 * A work item of several parts is one page, whichever part opened it: titled as the whole; its side
 * column one Progress made of the parts' ledgers, each folding, and one Sessions; its plan the plans
 * of the parts whose ledgers are unfolded (those with steps left at first, and the part opened, which
 * comes into view); its shelf every part's slates and diagrams; its statistics every part's.
 */
export function PlanPage({ work, snapshot, target }: { work: Work; snapshot: Snapshot; target: WorkTarget }) {
  const { listed } = useWindow();
  const parts = workParts(work, snapshot);
  const works = parts ? parts.parts.flatMap(part => part.work ? [part.work] : []) : [work];
  const lead = parts ? leadPart(parts) : work;
  const listing = listed(work.id);
  const wholeListing = parts ? listed(parts.whole.id) : listing;
  const asks = works.flatMap(item => slateAsks(item, snapshot));
  // The plan's sessions, read again as its folder changes; every part's, for a work item of several.
  const sessionLists = usePartsSessions(works.map(item => item.id), '');
  const sessions = useMemo(() => sessionLists ? combineSessions(sessionLists) : [], [sessionLists]);
  // A heading asked for unfolds the part it is in, the first part too.
  const unfolded = useMemo(() => parts ? new Set([...unfoldedParts(parts), ...target.anchor || target.step ? [work.id] : []]) : new Set<string>(), [parts?.whole.id, work.id, target.anchor, target.step]);
  // The parts unfolded in the plan now, which the side column's ledgers follow; as they start for each work item opened.
  const [folding, setFolding] = useState<{ work: string; open: ReadonlySet<string> } | null>(null);
  const open = folding?.work === work.id ? folding.open : unfolded;
  const setOpen = (change: (was: ReadonlySet<string>) => ReadonlySet<string>) => setFolding(was => ({ work: work.id, open: change(was?.work === work.id ? was.open : unfolded) }));
  // Stops holding the part opened at the top of the plan (PartSections), as the person folds or unfolds a part.
  const release = useRef<(() => void) | null>(null);
  // A part unfolded in its ledger comes into view in the plan (PartSections).
  const reveal = useRef<string | null>(null);
  const toggle = (id: string, now: boolean) => {
    release.current?.();
    reveal.current = now ? id : null;
    setOpen(was => { const next = new Set(was); if (now) next.add(id); else next.delete(id); return next; });
  };
  // What changed since the plan was last read is marked on the plan of the part opened.
  const reading: Document | undefined = defaultDocument(work);
  const readsPlan = reading === planDocument(work) && reading?.format === 'markdown';
  const changes = usePlanSeen(work, snapshot, readsPlan);
  const leadNumber = parts && lead !== parts.whole ? parts.parts.find(part => part.id === lead.id)?.number : undefined;
  // Its tags: every part's, each once.
  const tags = parts ? [...new Set(works.flatMap(item => listed(item.id)?.tags ?? []))] : listing?.tags;
  // The projects the work is in: every part's, each once.
  const projects = parts ? [...new Map(works.flatMap(item => listed(item.id)?.projects ?? []).map(project => [project.project, project])).values()] : listing?.projects;
  return <Page className="work-page" breadcrumbs={<Trail work={work.id} here whole={parts?.open === 0} />}
    title={parts ? parts.whole.title : work.title} meta={parts && <span className="work-number">{wholeNumber(work.id)} · {plural(parts.parts.length, 'part')}</span>}
    toolbar={<StatusLine work={lead} status={statusOf(lead)} projects={projects} asks={asks}
      part={leadNumber !== undefined ? 'Part ' + leadNumber : undefined} allSteps={parts ? works.flatMap(shownSteps) : undefined} />}
    description={wholeListing?.summary}>
    <div className="work-layout">
      {tags?.length ? <div className="work-header"><TagList tags={tags} className="work-tags" /></div> : null}
      <div className="work-main">
        {parts ? <PartSections key={work.id} parts={parts} open={open} setOpen={setOpen} release={release} reveal={reveal} snapshot={snapshot} target={target} changes={changes} readsPlan={readsPlan} />
          : <>{changes && <ChangesNote changes={changes} sections={readsPlan} />}<WorkReading work={work} snapshot={snapshot} anchor={target.anchor ?? null} changes={changes} readsPlan={readsPlan} /></>}
      </div>
      <WorkShelf works={works} asks={asks} />
      <PlanAside work={work} works={works} snapshot={snapshot} found={target.step ?? null} sessions={sessions} finished={changes?.steps}
        partsAside={parts && { parts, open, toggle }} key={work.id} />
    </div>
    {/* The statistics, once agents reported or a session worked on it: below the plan, the side column and the shelf, whichever ends last. */}
    {(sessions.length > 0 || works.some(item => item.statistics?.reports)) && <Suspense fallback={null}>
      <WorkStatistics key={work.id} work={work} sessionLists={sessionLists} reveal={target.view === 'statistics'} />
    </Suspense>}
  </Page>;
}

/**
 * A work item's plan, or its README or first document, read. The plan of the work item the page
 * opened (given its `changes`) is the page's reading (`plan-reading`) and marks what changed since
 * it was last read.
 */
function WorkReading({ work, snapshot, anchor, changes, readsPlan }: { work: Work; snapshot: Snapshot; anchor: string | null; changes?: PlanChanges | null; readsPlan: boolean }) {
  const plan = planDocument(work);
  const reading: Document | undefined = defaultDocument(work);
  const references = useReferences(reading, work.id, reading?.format === 'markdown');
  if (!reading) return <EmptyState className="page-empty" title="Nothing to read here" description="This work item has no plan." />;
  return <div id={changes !== undefined ? 'plan-reading' : undefined}><Reader key={reading.path} file={reading} snapshot={snapshot} anchor={anchor} references={references} hideTitle={work.title} plan={reading === plan}
    sections={changes && readsPlan ? { changed: changes.sections, onDigests: changes.onDigests } : undefined}
    empty={reading === plan && (work.design === noDesign ? 'No plan text: this work is tracked by its steps.' : 'The plan has no text yet.')} /></div>;
}

/**
 * The plans of the parts whose ledgers are unfolded, in order, each under a plain heading (its number
 * and title; the ledger has its status and steps), with its summary (the first part's is the page's).
 * Every part's plan is drawn, those folded hidden. The part the page opened comes into view and marks
 * what changed since its plan was last read, unfolding when steps of it finished. A part the project
 * does not have is left out.
 */
function PartSections({ parts, open, setOpen, release, reveal, snapshot, target, changes, readsPlan }: {
  parts: Parts; snapshot: Snapshot; target: WorkTarget; changes: PlanChanges | null; readsPlan: boolean;
  /** The parts unfolded now, in the side column's ledgers, kept by the page. */
  open: ReadonlySet<string>; setOpen(change: (was: ReadonlySet<string>) => ReadonlySet<string>): void;
  /** Where the hold of the part opened at the top puts its stop, for a fold or unfold to end it. */
  release: { current: (() => void) | null };
  /** A part just unfolded in its ledger, to bring into view. */
  reveal: { current: string | null };
}) {
  const { listed, projectId } = useWindow();
  const record = useSeenRecord(projectId);
  // Every part's plan is drawn as the page opens, those folded hidden: a part unfolded shows its plan
  // at once, with no wait and nothing growing under the reader, and one folded again keeps what it
  // marked as read.
  const opened = parts.parts[parts.open];
  const section = useRef<HTMLDivElement>(null);
  // A part unfolded in its ledger glides into view, unless its start is in view already; meanwhile the
  // side columns hold still (`data-revealing` on the scroller, which useStickyColumn reads), so the
  // ledger just clicked stays under the pointer.
  useEffect(() => {
    const id = reveal.current;
    if (!id || !open.has(id)) return;
    reveal.current = null;
    const element = parted.current?.querySelector<HTMLElement>(`.work-part[data-part="${parts.parts.find(part => part.id === id)?.number}"]`), scroller = element && scrollParent(element);
    if (!element || !scroller) return;
    const top = element.getBoundingClientRect().top, view = scroller.getBoundingClientRect();
    if (top >= view.top && top <= view.top + view.height * 0.6) return;
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.dataset.revealing = '';
    const done = () => { delete scroller.dataset.revealing; scroller.removeEventListener('scrollend', done); window.clearTimeout(timer); };
    const timer = window.setTimeout(done, 1200);
    scroller.addEventListener('scrollend', done);
    element.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
    if (!smooth) done();
  }, [open]);
  // Opened at a part other than the first, the page starts at it, unless it comes back where it was
  // left (the window restoring a step back, or where the plan was last read, says so on its scroller);
  // a heading asked for scrolls on from there. The plans unfolded above it come in after, so it is put
  // back at the top as they grow, with the browser's scroll anchoring off meanwhile (`data-placing`
  // on the scroller, which the window's own restore leaves alone), until anything
  // else moves the page (the person, with the wheel, keys or the scrollbar), a part is folded or
  // unfolded, or a few seconds pass.
  const parted = useRef<HTMLDivElement>(null);
  // Set once this page placed the part, so an effect run again (development's StrictMode) carries on.
  const placing = useRef(false);
  useEffect(() => {
    const element = section.current, list = parted.current, scroller = element && scrollParent(element);
    if (parts.open === 0 || target.anchor || target.view === 'statistics' || !element || !list || !scroller || 'restoring' in scroller.dataset || (!placing.current && scroller.scrollTop !== 0)) return;
    placing.current = true;
    let placed = 0;
    const place = () => { element.scrollIntoView({ block: 'start' }); placed = scroller.scrollTop; };
    const moved = () => Math.abs(scroller.scrollTop - placed) > 1;
    const grow = () => { if (moved()) stop(); else place(); };
    const scroll = () => { if (moved()) stop(); };
    const observer = new ResizeObserver(grow);
    const stop = () => { observer.disconnect(); window.clearTimeout(timer); scroller.removeEventListener('scroll', scroll); delete scroller.dataset.placing; release.current = null; };
    const timer = window.setTimeout(stop, 3000);
    release.current = stop;
    scroller.dataset.placing = '';
    place();
    observer.observe(list);
    scroller.addEventListener('scroll', scroll, { passive: true });
    return stop;
  }, []);
  // Steps of the part opened that finished since its plan was last read unfold it, once, as the page opens.
  const unfoldedFinished = useRef(false);
  useEffect(() => {
    if (!changes || unfoldedFinished.current) return;
    unfoldedFinished.current = true;
    if (changes.steps.size) setOpen(was => new Set([...was, opened.id]));
  }, [changes]);
  // A part unfolded counts as opened: it is no longer New on the hub.
  const subjects = snapshot.work;
  useEffect(() => {
    if (record === undefined) return;
    const at = new Date().toISOString();
    // The part opened is recorded by its visit (usePlanSeen).
    for (const part of parts.parts) if (part.work && part !== opened && open.has(part.id) && workMark(record, workSubject(part.work)) === 'new') rememberWork(projectId, part.id, openedPatch(record, part.id, at), subjects.map(workSubject));
  }, [open, record === undefined]);
  return <div ref={parted} className="work-parts">
    {!open.size && <p className="work-parts-empty">Unfold a part in Progress to read its plan here.</p>}
    {parts.parts.map(part => {
      if (!part.work) return null;
      const work = part.work, isOpened = part === opened;
      const summary = work === parts.whole ? null : listed(work.id)?.summary;
      return <div key={part.id} ref={isOpened ? section : undefined} className="work-part" data-part={part.number} hidden={!open.has(part.id)}>
        <Text render={<h2 />} variant="title" className="work-part-heading"><span className="work-part-number">Part {part.number} · </span>{work.title}</Text>
        <div className="work-part-body">
          {summary && <Text render={<p />} variant="body-sm" emphasis="muted" className="work-part-summary">{summary}</Text>}
          {isOpened && changes && <ChangesNote changes={changes} sections={readsPlan} />}
          <WorkReading work={work} snapshot={snapshot} anchor={isOpened ? target.anchor ?? null : null} changes={isOpened ? changes : undefined} readsPlan={readsPlan} />
        </div>
      </div>;
    })}
  </div>;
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
  const toSteps = (event: MouseEvent) => {
    event.preventDefault();
    const step = document.querySelector('[data-seen-steps] .ledger-step[data-finished]');
    // A part's ledger folded opens first.
    step?.closest('details')?.setAttribute('open', '');
    step?.scrollIntoView({ block: 'nearest' });
  };
  return <Text render={<p />} variant="body-sm" emphasis="muted" className="plan-changes">
    <span className="plan-changes-mark" aria-hidden="true" />
    <span className="plan-changes-text">
      {sections && <Link href="#" onClick={toSections}>{sections}</Link>}{sections && steps > 0 && ' and '}{steps > 0 && <Link href="#" onClick={toSteps}>{plural(steps, 'step')} finished</Link>}
      {' '}since you last read it{changes.read && <Hint content={absoluteDate(changes.read)}><span>, {relativeDate(changes.read)}</span></Hint>}.
    </span>
    <Button variant="ghost" size="sm" className="plan-changes-clear" onClick={changes.markRead}>Mark as read</Button>
  </Text>;
}
