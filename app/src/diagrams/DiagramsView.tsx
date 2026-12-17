import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DiagramPanel, ViewerErrorBoundary } from '@envsemble/coord-diagrams/react';
import type { ViewerPayload } from '@envsemble/coord-diagrams';
import '@envsemble/coord-diagrams/embedded.css';
import type { DiagramEntry, DiagramHistoryEntry, Target, Work } from '../types';
import { api } from '../api';
import { diagramTarget } from '../navigation/targets';
import { selectDiagram } from './diagramSelection';
import { familyLayers, historyKey, historyLabels, stepLayer } from './layers';
import { elementId } from '@envsemble/coord/planning/provenance';
import { Alert, Spinner, VisuallyHidden, useThemePreference } from '@envsemble/envui';
import { EmptyState } from '../ui/EmptyState';
import { Trail } from '../ui/Trail';
import { DiagramIcon } from '../ui/icons';
import { useWindow } from '../window/windowContext';
import { useOpenedFile } from '../seen/useOpenedFile';

type DiagramTarget = Extract<Target, { kind: 'diagram' }>;

/** A diagram's payload as the host answers: with the payloads of the rest of its family, laid out together. */
type Answer = ViewerPayload & { siblings?: { path: string; payload: ViewerPayload }[] };
/** Payloads that arrived together, by path, and the revisions of the files they were drawn from. */
interface Loaded { payloads: Map<string, ViewerPayload>; revisions: string }
function loadedFrom(path: string, answer: Answer, revisions: string): Loaded {
  const { siblings = [], ...payload } = answer;
  return { payloads: new Map<string, ViewerPayload>([[path, payload], ...siblings.map(item => [item.path, item.payload] as [string, ViewerPayload])]), revisions };
}

const noDiagrams: DiagramEntry[] = [];
const noHistory: DiagramHistoryEntry[] = [];
/** Versions of other work items kept for scrubbing back to them, at most. */
const keptVersions = 16;

/** What is wrong with a diagram that cannot be drawn, line by line. */
function Problems({ diagram }: { diagram: DiagramEntry }) {
  return <EmptyState icon={<DiagramIcon />} title="This diagram has problems" description={<>
    <span>{diagram.path} cannot be drawn until they are fixed. <code>coord check</code> reports them too.</span>
    <ul className="diagram-problems">{diagram.problems.slice(0, 8).map((problem, index) => <li key={index}>Line {problem.line}, column {problem.column}: {problem.message}</li>)}</ul>
  </>} />;
}

/** Whether a key press belongs to a field, where `[` and `]` are typed. */
const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * A work item's diagram, one of its `.puml` files, filling the window below its top rows. A capture,
 * the later captures compared with it and the proposals over it are one diagram with layers: they
 * arrive together, so another layer shows at once in the same panel, each laid out for what it
 * holds. The Files tree lists a diagram's layers under its first file; the viewer's Version control and `[` and `]` step through them; each switch is a step Back returns from.
 * A capture's model has a history across the project: every capture of what it was captured from and
 * the proposals over them, in time. Where it has, a scrubber along the canvas's bottom (and `[` and `]`)
 * steps through it in place of the Version control: a version of this work item is selected as a layer
 * is; one of another work item is shown here, its trail leading to it there.
 * Another diagram opens from the Files tree, a plan's link or Search.
 */
export function DiagramsView({ work, target }: { work: Work; target: DiagramTarget }) {
  const { projectId, retarget, files } = useWindow();
  const { theme } = useThemePreference();
  const [diagrams, setDiagrams] = useState<DiagramEntry[] | null>(null);
  const [listError, setListError] = useState('');
  const [diagramError, setDiagramError] = useState<{ path: string; message: string } | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [shown, setShown] = useState('');
  const [history, setHistory] = useState<DiagramHistoryEntry[]>(noHistory);
  // A version of the model's history from another work item, shown here, and the payloads of such
  // versions as they arrive (requests kept, so scrubbing back shows one at once).
  const [elsewhere, setElsewhere] = useState<{ workId: string; path: string } | null>(null);
  const [elsewhereLoaded, setElsewhereLoaded] = useState<{ key: string; payload: ViewerPayload } | null>(null);
  const [elsewhereError, setElsewhereError] = useState<{ key: string; message: string } | null>(null);
  const versionsElsewhere = useRef(new Map<string, Promise<ViewerPayload>>());
  const listed = diagrams ?? noDiagrams;
  const selected = selectDiagram(listed, shown, target.path || '');
  const entry = listed.find(diagram => diagram.path === selected);
  // The files drawn with this one, at the revisions listed now: its family, and the scenarios a class diagram shows.
  const family = entry?.family ? listed.filter(diagram => diagram.family === entry.family) : entry ? [entry] : [];
  const drawn = [...family, ...listed.filter(diagram => family.some(member => member.path === diagram.scenarioOf))];
  const expected = drawn.map(diagram => diagram.path + '@' + diagram.revision).sort().join(' ');
  // Opened at its revision: the plan's side column no longer marks it New or Updated.
  useOpenedFile(work, entry?.path ?? null, entry?.revision ?? '', diagrams);

  // The list is read again whenever the folder's files change, and kept when it reads the same.
  useEffect(() => {
    let current = true;
    api.diagrams(projectId, work.id).then(next => {
      if (!current) return;
      setDiagrams(previous => previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next); setShown(previous => selectDiagram(next, previous)); setListError('');
    }).catch(error => {
      if (!current) return;
      setListError((error as Error).message); setDiagrams(previous => previous ?? []);
    });
    return () => { current = false; };
  }, [projectId, work.id, files]);
  useEffect(() => {
    // A diagram with problems is not drawn; its problems are shown instead.
    if (!selected || !diagrams || entry?.valid === false) { if (!selected) setLoaded(null); setDiagramError(null); return; }
    // A diagram that arrived with the one shown, at the revisions listed, needs no request.
    if (loaded?.payloads.has(selected) && loaded.revisions === expected) return;
    let current = true;
    api.diagram(projectId, work.id, selected).then(answer => {
      if (!current) return;
      setLoaded(loadedFrom(selected, answer as Answer, expected)); setDiagramError(null);
    }).catch(error => { if (current) setDiagramError({ path: selected, message: (error as Error).message }); });
    return () => { current = false; };
  }, [projectId, selected, expected, work.id, diagrams, entry?.valid]);

  const layers = useMemo(() => familyLayers(listed, selected), [listed, selected]);
  const select = useCallback((next: string) => retarget(diagramTarget(work.id, next)), [retarget, work.id]);
  // The versions the viewer's toolbar switches between, as the Files tree names them.
  const versions = useMemo(() => layers.length ? { items: layers.map(layer => ({ key: layer.path, label: layer.label })), value: selected, onChange: select } : null, [layers, selected, select]);

  // The model's history, read again as the folder's files change; another diagram opens here.
  const source = entry?.valid ? entry.source : null;
  useEffect(() => { setElsewhere(null); }, [work.id, target.path]);
  useEffect(() => {
    versionsElsewhere.current.clear();
    if (!source || !selected) { setHistory(noHistory); return; }
    let current = true;
    api.diagramHistory(projectId, work.id, selected).then(next => {
      if (current) setHistory(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    }).catch(() => { if (current) setHistory(noHistory); });
    return () => { current = false; };
    // The history is the model's: another of its versions selected here reads the same one.
  }, [projectId, work.id, source, files]);
  /** Another work item's version of the model, asked for once and kept, with the versions that arrive with it. */
  const versionElsewhere = useCallback((workId: string, path: string) => {
    const kept = versionsElsewhere.current;
    const key = historyKey({ workId, path });
    let pending = kept.get(key);
    if (!pending) {
      const answer = api.diagram(projectId, workId, path) as Promise<Answer>;
      pending = answer.then(({ siblings = [], ...payload }) => {
        for (const sibling of siblings) {
          const other = historyKey({ workId, path: sibling.path });
          if (!kept.has(other)) kept.set(other, Promise.resolve(sibling.payload));
        }
        return payload as ViewerPayload;
      });
      kept.set(key, pending);
      pending.catch(() => kept.delete(key));
      while (kept.size > keptVersions) kept.delete(kept.keys().next().value!);
    }
    return pending;
  }, [projectId]);
  const shownKey = elsewhere ? historyKey(elsewhere) : historyKey({ workId: work.id, path: selected });
  useEffect(() => {
    if (!elsewhere) return;
    let current = true;
    const key = historyKey(elsewhere);
    versionElsewhere(elsewhere.workId, elsewhere.path).then(payload => {
      if (current) { setElsewhereLoaded({ key, payload }); setElsewhereError(null); }
    }).catch(error => { if (current) setElsewhereError({ key, message: (error as Error).message }); });
    return () => { current = false; };
  }, [elsewhere, versionElsewhere]);
  const historyItems = useMemo(() => historyLabels(history), [history]);
  // The version shown: the file itself, or a capture it is a copy of.
  const at = history.findIndex(item => historyKey(item) === shownKey || item.copies.some(copy => historyKey(copy) === shownKey));
  // A version's file in this work item: itself, or its copy here.
  const here = useCallback((version: DiagramHistoryEntry) => version.workId === work.id ? version.path : version.copies.find(copy => copy.workId === work.id)?.path ?? null, [work.id]);
  // A version shown from another work item leaves once the history no longer has it.
  useEffect(() => {
    if (elsewhere && history.length && !history.some(item => historyKey(item) === historyKey(elsewhere))) setElsewhere(null);
  }, [history, elsewhere]);
  // The versions either side of the one shown, from other work items, are asked for ahead.
  useEffect(() => {
    for (const next of [history[at - 1], history[at + 1]])
      if (next && !here(next)) versionElsewhere(next.workId, next.path).catch(() => { /* Shown when chosen. */ });
  }, [history, at, here, versionElsewhere]);
  const scrub = useCallback((key: string) => {
    const version = history.find(item => historyKey(item) === key);
    if (!version) return;
    const local = here(version);
    if (!local) { setElsewhere({ workId: version.workId, path: version.path }); return; }
    setElsewhere(null);
    if (local !== selected) select(local);
  }, [history, here, selected, select]);
  const scrubbed = useMemo(() => historyItems.length > 1 && at >= 0 ? { items: historyItems, value: historyItems[at].key, onChange: scrub } : null, [historyItems, at, scrub]);

  // `[` and `]` step to the previous and next version: in the model's history where it has one, else
  // among the diagram's layers.
  useEffect(() => {
    if (!scrubbed && !layers.length) return;
    const key = (event: KeyboardEvent) => {
      // AltGr, which some layouts need for [ and ], reports Ctrl and Alt together on Windows.
      const altGraph = event.ctrlKey && event.altKey;
      if ((event.key !== '[' && event.key !== ']') || (!altGraph && (event.ctrlKey || event.altKey)) || event.metaKey || event.defaultPrevented || typing(event.target)) return;
      const step = event.key === ']' ? 1 : -1;
      if (scrubbed) {
        const next = scrubbed.items[at + step];
        if (!next) return;
        event.preventDefault();
        scrub(next.key);
        return;
      }
      const next = stepLayer(layers, selected, step);
      if (!next || next === selected) return;
      event.preventDefault();
      select(next);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [scrubbed, at, scrub, layers, selected, select]);

  // The viewer draws again only when what it is given changes: the element in focus stays the same
  // object while nothing of its does.
  const error = elsewhere ? (elsewhereError?.key === shownKey ? elsewhereError.message : '') : diagramError?.path === selected ? diagramError.message : '';
  const notices = [listError, error].filter(Boolean);
  const own = entry?.valid === false ? undefined : loaded?.payloads.get(selected);
  // Another work item's version, once it arrives; until then the version shown before stays, marked
  // as loading, and if it cannot be read, its error alone.
  // The panel is mounted again only once another work item's version arrives, not while it loads.
  const shownBefore = useRef<{ payload: ViewerPayload | undefined; from: string | null }>({ payload: undefined, from: null });
  const arrived = elsewhere && elsewhereLoaded?.key === shownKey ? elsewhereLoaded.payload : undefined;
  const loading = Boolean(elsewhere && !arrived && !error);
  const onScreen = elsewhere ? (arrived ? { payload: arrived, from: elsewhere.workId } : error ? { payload: undefined, from: null } : shownBefore.current) : { payload: own, from: null };
  if (onScreen.payload) shownBefore.current = onScreen;
  const payload = onScreen.payload;
  const focus = useMemo(() => !elsewhere && payload && target.element ? { kind: 'node' as const, id: elementId(payload.model, target.element) } : null, [elsewhere, payload, target.element]);
  const empty = diagrams && !listed.length && !selected;
  // The plan's breadcrumb, at the diagram's top left, as on the plan's other pages, ending at the diagram shown;
  // for another work item's version, that work item's, its last crumb opening the version there.
  const title = entry?.title;
  const other = elsewhere && history.find(item => historyKey(item) === shownKey);
  const trail = useMemo(() => other
    ? <Trail work={other.workId} items={[{ label: other.title, target: diagramTarget(other.workId, other.path) }]} />
    : <Trail work={work.id} items={title ? [{ label: title }] : []} />, [other, work.id, title]);

  // The diagram is named by the Files tree, where it is marked; its name heads the page for assistive technology.
  return <section className="diagrams" aria-label="Work diagrams">
    {entry && <VisuallyHidden render={<h1 />} className="diagram-title">{entry.title}</VisuallyHidden>}
    <div className="diagrams-canvas">
      {payload ? <ViewerErrorBoundary key={(onScreen.from ? onScreen.from + ':' : '') + (payload.family ?? selected)} resetKey={payload.model.document?.revision.id}>
        <DiagramPanel payload={payload} theme={theme} focus={focus} sections={trail} versions={scrubbed ? null : versions} history={scrubbed} />
      </ViewerErrorBoundary>
      : <>
        <div className="diagrams-trail">{trail}</div>
        {!diagrams ? <div className="diagrams-state"><Spinner label="Loading diagrams" /></div>
          : empty ? <div className="diagrams-state"><EmptyState icon={<DiagramIcon />} title="No diagrams yet" description="Diagrams appear here when your agent writes PlantUML (.puml) files into this work folder; the coord skill tells it how." /></div>
          : entry && !entry.valid ? <div className="diagrams-state"><Problems diagram={entry} /></div>
          : <div className="diagrams-state">{error ? null : <Spinner label="Loading the diagram" />}</div>}
      </>}
      {(notices.length > 0 || (loading && payload)) && <div className="diagrams-notices" role="status">
        {loading && payload && <div className="diagrams-loading"><Spinner label="Loading this version" /></div>}
        {notices.map((message, index) => <Alert tone="warning" key={index}>{message}</Alert>)}
      </div>}
    </div>
  </section>;
}
