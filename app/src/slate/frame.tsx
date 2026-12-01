// A slate's frame: the document Coord runs one slate in, on an origin of its own (coord://page), so a
// slate that fails or hangs takes only its frame with it. It supplies Coord's stack to the slate's
// build (React, envUI with its entry points and icons, the diagram viewer, @envsemble/coord-slate),
// loading what the build imports, and talks to the window through the port it is handed.
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as reactDOM from 'react-dom';
import * as reactDOMClient from 'react-dom/client';
import { createRoot, type Root } from 'react-dom/client';
import * as envui from '@envsemble/envui';
import { Page, Theme } from '@envsemble/envui';
import * as coordSlate from './coordSlate';
import type { ColorScheme, FrameInit, FromFrame, SlateInfo, ToFrame } from './slateMessages';
import { evaluateSlate, SlateBoundary, SlateFailed, type Module } from './run';
import './frame.css';

/** What every slate has at hand (`@envsemble/coord-page` is `@envsemble/coord-slate`'s name from before slates). */
const ready: Record<string, Module> = {
  react: React as unknown as Module, 'react/jsx-runtime': jsxRuntime as unknown as Module, 'react/jsx-dev-runtime': jsxRuntime as unknown as Module,
  'react-dom': reactDOM as unknown as Module, 'react-dom/client': reactDOMClient as unknown as Module,
  '@envsemble/envui': envui as unknown as Module, '@envsemble/coord-slate': coordSlate as unknown as Module, '@envsemble/coord-page': coordSlate as unknown as Module,
};
/** What loads when a slate imports it. */
const later: Record<string, () => Promise<unknown>> = {
  '@envsemble/envui/code': () => import('@envsemble/envui/code'),
  '@envsemble/envui/markdown': () => import('@envsemble/envui/markdown'),
  '@envsemble/envui/diff': () => import('@envsemble/envui/diff'),
  '@envsemble/envui/messages': () => import('@envsemble/envui/messages'),
  '@envsemble/coord-diagrams/react': () => Promise.all([import('@envsemble/coord-diagrams/react'), import('@envsemble/coord-diagrams/embedded.css')]).then(([module]) => module),
};
// envUI's icons, one module each, loaded as a slate imports them.
const icons = import.meta.glob('../../../node_modules/@envsemble/envui/dist/icons/*.js');
const iconModules = new Map(Object.entries(icons).map(([file, load]) => [file.slice(file.lastIndexOf('/') + 1, -3), load]));

async function load(specifier: string): Promise<void> {
  if (ready[specifier]) return;
  const icon = /^@envsemble\/envui\/icons\/([^/]+)$/.exec(specifier);
  const loader = icon ? iconModules.get(icon[1]) : later[specifier];
  if (!loader) throw new Error(`${specifier} is not part of Coord's stack.`);
  ready[specifier] = await loader() as Module;
}
function require(specifier: string): Module {
  const module = ready[specifier];
  if (!module) throw new Error(`${specifier} is not part of Coord's stack.`);
  return module;
}

let port: MessagePort | null = null;
let info: SlateInfo | null = null;
let theme: ColorScheme = 'light';
let root: Root | null = null;
let shown: { Component: React.ComponentType; build: number } | null = null;
let failure: string | null = null;
const listeners = new Set<(paths: string[]) => void>();
const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
let requests = 0;

function post(message: FromFrame) { port?.postMessage(message); }

function render() {
  root ??= createRoot(document.getElementById('root')!);
  document.documentElement.dataset.theme = theme;
  // Every slate on the gutters of Coord's pages, in their centred column.
  root.render(<Theme theme={theme} className="slate-theme"><Page>
    {failure ? <SlateFailed message={failure} /> : shown ? <SlateBoundary build={shown.build} onError={message => post({ type: 'failed', message })}><shown.Component key={shown.build} /></SlateBoundary> : null}
  </Page></Theme>);
}

async function run(message: Extract<ToFrame, { type: 'build' }>) {
  try {
    await Promise.all(message.imports.map(load));
    const Component = evaluateSlate(message.code, require, info?.name ?? 'slate');
    let style = document.getElementById('slate-style');
    if (!style) { style = document.createElement('style'); style.id = 'slate-style'; document.head.append(style); }
    style.textContent = message.css;
    failure = null;
    shown = { Component, build: message.build };
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
    post({ type: 'failed', message: failure });
  }
  render();
}

function receive(event: MessageEvent<ToFrame>) {
  const message = event.data;
  if (message.type === 'build') void run(message);
  else if (message.type === 'theme') { theme = message.theme; render(); }
  else if (message.type === 'changed') for (const listener of listeners) listener(message.paths);
  else if (message.type === 'answer') {
    const waiting = pending.get(message.id);
    pending.delete(message.id);
    if (!waiting) return;
    if (message.ok) waiting.resolve(message.value); else waiting.reject(new Error(message.error));
  }
}

// The mouse's back and forward buttons step through the window's history, as everywhere in Coord:
// the frame keeps them from its own history and hands them to the window, which takes them as if
// they were pressed on it.
for (const type of ['mousedown', 'mouseup', 'auxclick'] as const) window.addEventListener(type, event => {
  if (event.button !== 3 && event.button !== 4) return;
  event.preventDefault();
  if (type !== 'auxclick') post({ type: 'mouse', event: type, button: event.button });
}, true);

// Failures outside React (a promise nobody awaited, an event handler) show in place of the slate. A
// ResizeObserver loop is the browser's notice that some resizes wait for the next frame (an envUI menu
// opening causes one), not a failure: it carries no error and nothing broke.
window.addEventListener('error', event => {
  if (!event.error && event.message.startsWith('ResizeObserver loop')) return;
  failure = event.message; post({ type: 'failed', message: event.message }); render();
});
window.addEventListener('unhandledrejection', event => { const message = event.reason instanceof Error ? event.reason.message : String(event.reason); post({ type: 'failed', message }); });

// The window starts the slate: once, from the window that holds this frame.
window.addEventListener('message', (event: MessageEvent<FrameInit>) => {
  if (port || event.source !== window.parent || event.data?.type !== 'coord-slate:init' || !event.ports[0]) return;
  port = event.ports[0];
  info = event.data.slate;
  theme = event.data.theme;
  document.title = info.name;
  coordSlate.connect({
    slate: info,
    request: (method, params) => new Promise((resolve, reject) => {
      const id = ++requests;
      pending.set(id, { resolve, reject });
      post({ type: 'request', id, method, params } as FromFrame);
    }),
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    diagramPanel: () => load('@envsemble/coord-diagrams/react').then(() => ready['@envsemble/coord-diagrams/react'].DiagramPanel as coordSlate.DiagramPanelComponent),
  });
  port.onmessage = receive;
  render();
});
