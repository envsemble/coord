import { useCallback, useEffect, useMemo, useState } from 'react';
import { DiagramPanel, ViewerErrorBoundary } from '@envsemble/coord-diagrams/react';
import type { ViewerPayload } from '@envsemble/coord-diagrams';
import '@envsemble/coord-diagrams/embedded.css';
import type { DiagramEntry, Target, Work } from '../types';
import { api } from '../api';
import { diagramTarget } from '../navigation/targets';
import { selectDiagram } from './diagramSelection';
import { familyLayers, stepLayer } from './layers';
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
  // `[` and `]` step to the previous and next layer.
  useEffect(() => {
    if (!layers.length) return;
    const key = (event: KeyboardEvent) => {
      // AltGr, which some layouts need for [ and ], reports Ctrl and Alt together on Windows.
      const altGraph = event.ctrlKey && event.altKey;
      if ((event.key !== '[' && event.key !== ']') || (!altGraph && (event.ctrlKey || event.altKey)) || event.metaKey || event.defaultPrevented || typing(event.target)) return;
      const next = stepLayer(layers, selected, event.key === ']' ? 1 : -1);
      if (!next || next === selected) return;
      event.preventDefault();
      select(next);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [layers, selected, select]);

  // The viewer draws again only when what it is given changes: the element in focus stays the same
  // object while nothing of its does.
  const error = diagramError?.path === selected ? diagramError.message : '';
  const notices = [listError, error].filter(Boolean);
  const payload = entry?.valid === false ? undefined : loaded?.payloads.get(selected);
  const focus = useMemo(() => payload && target.element ? { kind: 'node' as const, id: elementId(payload.model, target.element) } : null, [payload, target.element]);
  const empty = diagrams && !listed.length && !selected;
  // The plan's breadcrumb, at the diagram's top left, as on the plan's other pages, ending at the diagram shown.
  const title = entry?.title;
  const trail = useMemo(() => <Trail work={work.id} items={title ? [{ label: title }] : []} />, [work.id, title]);

  // The diagram is named by the Files tree, where it is marked; its name heads the page for assistive technology.
  return <section className="diagrams" aria-label="Work diagrams">
    {entry && <VisuallyHidden render={<h1 />} className="diagram-title">{entry.title}</VisuallyHidden>}
    <div className="diagrams-canvas">
      {payload ? <ViewerErrorBoundary key={payload.family ?? selected} resetKey={payload.model.document?.revision.id}>
        <DiagramPanel payload={payload} theme={theme} focus={focus} sections={trail} versions={versions} />
      </ViewerErrorBoundary>
      : <>
        <div className="diagrams-trail">{trail}</div>
        {!diagrams ? <div className="diagrams-state"><Spinner label="Loading diagrams" /></div>
          : empty ? <div className="diagrams-state"><EmptyState icon={<DiagramIcon />} title="No diagrams yet" description="Diagrams appear here when your agent writes PlantUML (.puml) files into this work folder; the coord skill tells it how." /></div>
          : entry && !entry.valid ? <div className="diagrams-state"><Problems diagram={entry} /></div>
          : <div className="diagrams-state">{error ? null : <Spinner label="Loading the diagram" />}</div>}
      </>}
      {notices.length > 0 && <div className="diagrams-notices" role="status">{notices.map((message, index) => <Alert tone="warning" key={index}>{message}</Alert>)}</div>}
    </div>
  </section>;
}
