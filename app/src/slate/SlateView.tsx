// A work item's slate, in place: the slate's build running in a frame of its own (coord://page), which
// fills the window beside Files as a diagram does. The window builds the slate through the slate's
// host, hands the build to the frame, and answers the frame's requests (its files, the Coord tools,
// the work item's diagrams). As the agent changes the slate, it is built again and shown again, like
// a dev server's page; a change to a file the slate only reads tells the slate, which reads it again.
// Export saves the slate as one HTML file to send to someone outside Coord (main/slates/exportSlate.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Spinner, Tooltip, VisuallyHidden, useThemePreference } from '@envsemble/envui';
import type { SlateBuild, SlateProblem, Work } from '../types';
import { api } from '../api';
import { diagramTarget, documentTarget, slateAt, slateTarget } from '../navigation/targets';
import { workRelative } from '@envsemble/coord/platform/paths';
import { Trail } from '../ui/Trail';
import { useWindow } from '../window/windowContext';
import { DownloadIcon } from '../ui/icons';
import type { FrameInit, FromFrame, SlateInfo, Request, ToFrame } from './slateMessages';
import { useOpenedFile } from '../seen/useOpenedFile';
import { useDiagramList } from '../diagrams/useDiagramList';
import { slateKey } from '../plan/shelf';

/** Where the frame's document is: coord://page in the app, the dev server's in development. */
function frameUrl() {
  return location.protocol === 'coord:' ? 'coord://page/page-frame.html' : location.origin + '/page-frame.html';
}
/** Each file of the planning folder as last read: its time and size, to tell which changed. */
function fileStamps(documents: { path: string; modified: string | null; size: number }[]) {
  return new Map(documents.map(document => [document.path, document.modified + ':' + document.size]));
}

export function SlateView({ work, folder, name, title }: { work: Work; folder: string; name: string; title: string }) {
  const { projectId, projectName, snapshot, files, open } = useWindow();
  const { theme } = useThemePreference();
  // Opened: the plan's side column no longer marks it New.
  useOpenedFile(work, slateKey(work, { path: folder }), '', useDiagramList(projectId, work.id, files));
  const frame = useRef<HTMLIFrameElement>(null);
  const port = useRef<MessagePort | null>(null);
  const [build, setBuild] = useState<SlateBuild | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const builds = useRef(0);
  const latest = useRef<{ build: SlateBuild | null; stamps: Map<string, string> }>({ build: null, stamps: new Map() });
  const info = useMemo<SlateInfo>(() => ({ name, title, folder, work: { id: work.id, title: work.title, path: work.path }, project: { id: projectId, name: projectName } }), [name, title, folder, work.id, work.title, work.path, projectId, projectName]);

  const send = useCallback((message: ToFrame) => port.current?.postMessage(message), []);
  const showBuild = useCallback((result: SlateBuild) => {
    latest.current.build = result;
    setBuild(result);
    setFailure(null);
    if (result.ok) send({ type: 'build', code: result.code, css: result.css, imports: result.imports, build: ++builds.current });
  }, [send]);
  // Builds can finish out of order: only the latest one asked for shows.
  const asked = useRef(0);
  const rebuild = useCallback(() => {
    const request = ++asked.current;
    api.slate(projectId, folder).then(result => { if (request === asked.current) showBuild(result); },
      (error: unknown) => { if (request === asked.current) setFailure(error instanceof Error ? error.message : String(error)); });
  }, [projectId, folder, showBuild]);

  // What the slate read and the diagrams it showed, by path: what an export carries.
  const shown = useRef({ files: new Set<string>(), diagrams: new Set<string>() });
  // What the frame asks of Coord.
  const answer = useCallback(async (request: Request): Promise<unknown> => {
    switch (request.method) {
      case 'read': shown.current.files.add(request.params.path); return api.readText(projectId, request.params.path);
      case 'write': return api.writeFile(projectId, request.params.path, request.params.content);
      case 'tool': {
        const outcome = await api.tool(projectId, request.params.name, request.params.input);
        if (!outcome.ok) throw new Error(outcome.error);
        return outcome.value;
      }
      case 'diagram': {
        const path = request.params.path;
        if (!path.startsWith(work.path + '/')) throw new Error('A slate shows the diagrams of its own work item.');
        shown.current.diagrams.add(path);
        return api.diagram(projectId, work.id, workRelative(path, work.path));
      }
      case 'open': {
        const path = request.params.path;
        const slate = slateAt(path, snapshot);
        const document = snapshot.documents.find(item => item.path === path);
        const owner = document && snapshot.work.find(item => item.id === document.workId);
        if (slate) open(slateTarget(slate.folder));
        else if (document) open(documentTarget(document, owner));
        else if (path.endsWith('.puml') && path.startsWith(work.path + '/')) open(diagramTarget(work.id, workRelative(path, work.path)));
        else throw new Error(`${path} is not in the planning folder.`);
        return null;
      }
    }
  }, [projectId, work.id, work.path, snapshot, open]);

  // The frame's requests are answered with what the window shows now.
  const answering = useRef(answer);
  answering.current = answer;
  // The frame is started when its document loads: again if it reloads.
  const started = useCallback(() => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    port.current?.close();
    const channel = new MessageChannel();
    port.current = channel.port1;
    channel.port1.onmessage = (event: MessageEvent<FromFrame>) => {
      const message = event.data;
      // The mouse's back or forward button pressed in the slate is the window's, as if pressed on it.
      if (message.type === 'mouse') { window.dispatchEvent(new MouseEvent(message.event, { button: message.button, cancelable: true })); return; }
      // A slate that fails shows why in its frame.
      if (message.type !== 'request') return;
      answering.current(message).then(value => send({ type: 'answer', id: message.id, ok: true, value }),
        (error: unknown) => send({ type: 'answer', id: message.id, ok: false, error: error instanceof Error ? error.message : String(error) }));
    };
    const init: FrameInit = { type: 'coord-slate:init', slate: info, theme };
    target.postMessage(init, '*', [channel.port2]);
    if (latest.current.build?.ok) showBuild(latest.current.build); else rebuild();
  }, [info, theme, send, showBuild, rebuild]);

  useEffect(() => () => { port.current?.close(); }, []);
  useEffect(() => { send({ type: 'theme', theme }); }, [theme, send]);
  // Another slate than before starts afresh.
  useEffect(() => { latest.current = { build: null, stamps: fileStamps(snapshot.documents) }; shown.current = { files: new Set(), diagrams: new Set() }; setBuild(null); setFailure(null); if (port.current) rebuild(); }, [folder]);
  // Live: the files it is built from changed, it is built again; the slate hears of every change.
  useEffect(() => {
    const stamps = fileStamps(snapshot.documents);
    const before = latest.current.stamps;
    latest.current.stamps = stamps;
    const changed = [...new Set([...stamps.keys(), ...before.keys()])].filter(path => stamps.get(path) !== before.get(path));
    if (!changed.length) return;
    const inputs = latest.current.build?.ok ? new Set(latest.current.build.inputs) : null;
    const source = /\.(?:tsx?|jsx?|css)$/i;
    if (!inputs || changed.some(path => inputs.has(path) || (path.startsWith(folder + '/') && source.test(path)))) rebuild();
    send({ type: 'changed', paths: changed });
  }, [files]);

  // The slate as one HTML file, as it shows now: what it read again, its folder's data and choices, its diagrams.
  const exportSlate = async () => {
    const paths = new Set([...shown.current.files, folder + '/choices.json',
      ...snapshot.documents.filter(document => document.path.startsWith(folder + '/') && exportedData.test(document.path) && document.size <= 1_000_000).map(document => document.path)]);
    const read = await Promise.all([...paths].map(path => api.readText(projectId, path).then(text => text.length <= 1_000_000 ? [path, text] as const : null, () => null)));
    const diagrams = await Promise.all([...shown.current.diagrams].map(path => api.diagram(projectId, work.id, workRelative(path, work.path)).then(payload => [path, payload] as const, () => null)));
    const html = await api.exportSlate(projectId, folder, { slate: info, files: Object.fromEntries(read.filter(entry => entry !== null)),
      diagrams: Object.fromEntries(diagrams.filter(entry => entry !== null)) as Record<string, Record<string, unknown>> });
    downloadText(html, name + '.html', 'text/html;charset=utf-8');
  };
  const trail = <Trail work={work.id} items={[{ label: title }]} />;
  const problems = build && !build.ok ? build.problems : null;
  return <section className="slate-view" aria-label={title}>
    <VisuallyHidden render={<h1 />}>{title}</VisuallyHidden>
    <div className="slate-view-trail">{trail}<ExportSlate disabled={!build?.ok} save={() => exportSlate()} /></div>
    <div className="slate-view-body">
      <iframe ref={frame} className="slate-frame" title={title} src={frameUrl()} onLoad={started} sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups"
        hidden={Boolean(problems)} />
      {!build && !failure && <div className="slate-view-state"><Spinner label="Building the slate" /></div>}
      {failure && <div className="slate-view-state"><Alert tone="danger" title="This slate can’t be built">{failure}</Alert></div>}
      {problems && <div className="slate-view-state"><Problems problems={problems} /></div>}
    </div>
  </section>;
}

/** Why a slate does not build, file by file, as `coord check` says it. */
function Problems({ problems }: { problems: SlateProblem[] }) {
  return <Alert tone="danger" title="This slate doesn’t build">
    <ul className="slate-problems">{problems.map((problem, index) => <li key={index}>
      {problem.file && <code>{problem.file}{problem.line ? ':' + problem.line : ''}</code>} {problem.text}
    </li>)}</ul>
  </Alert>;
}

/** The files of a slate's folder an export carries as they are: its data, not its code. */
const exportedData = /\.(?:json|md|txt|csv|tsv|ya?ml|puml)$/i;

/** Hands the browser text to save under a name: the save dialog says where. */
function downloadText(text: string, filename: string, type: string) {
  const href = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // The browser reads the blob after the click returns.
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** The slate's Export action, at the right of its trail: while it runs it says so, and what went wrong shows as a notice. */
function ExportSlate({ disabled, save }: { disabled: boolean; save(): Promise<void> }) {
  const { notify } = useWindow();
  const [pending, setPending] = useState(false);
  const run = () => {
    setPending(true);
    save().catch((error: unknown) => notify(error instanceof Error ? error.message : String(error), 'warning')).finally(() => setPending(false));
  };
  return <Tooltip content="Save it as one HTML file, which opens in any browser" side="bottom" align="end">
    <Button variant="ghost" size="sm" className="slate-export" start={<DownloadIcon />} disabled={disabled} pending={pending} onClick={run}>Export</Button>
  </Tooltip>;
}
