// A slate exported from Coord as one HTML file, to open in a browser outside Coord: what runs the
// slate there. main/slates/exportSlate.ts bundles it with the parts of Coord's stack the slate
// imports (built once with the app, main/slates/slateStack.ts) and the slate's own build, and the
// page carries the files the slate read, its choices and the diagrams it showed, as they were when
// it was exported. Nothing is saved from here and nothing is fetched: what would write (a choice)
// or reach Coord (a tool, opening a file) says it can't.
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { Page, Text, Theme } from '@envsemble/envui';
import * as coordSlate from './coordSlate';
import { evaluateSlate, SlateBoundary, SlateFailed, type Module } from './run';
import type { ColorScheme, Request, SlateInfo } from './slateMessages';
import './frame.css';
import './exportRuntime.css';

/** What an exported slate carries, as the page holds it (base64 JSON in #coord-slate-data). */
export interface ExportedSlate {
  slate: SlateInfo;
  /** The slate's build: one CommonJS module. */
  code: string;
  /** The files the slate read, by their paths in the planning folder: its choices and data. */
  files: Record<string, string>;
  /** The work item's diagrams it showed, by their paths, as Coord drew them. */
  diagrams: Record<string, unknown>;
  /** When it was exported (an ISO time). */
  exportedAt: string;
}

function readData(): ExportedSlate {
  const text = document.getElementById('coord-slate-data')?.textContent ?? '';
  const bytes = Uint8Array.from(atob(text.trim()), character => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as ExportedSlate;
}

const saving = 'This is a copy of the slate exported from Coord: nothing chosen here is saved.';

/** Run the exported slate, with the modules of the stack it imports (by their specifiers). */
export function start(modules: Record<string, Module>) {
  const data = readData();
  const ready: Record<string, Module> = { ...modules, '@envsemble/coord-slate': coordSlate as unknown as Module, '@envsemble/coord-page': coordSlate as unknown as Module };
  const answer = async (method: Request['method'], params: Request['params']): Promise<unknown> => {
    const path = 'path' in params ? params.path : '';
    switch (method) {
      case 'read': if (path in data.files) return data.files[path]; throw new Error(`${path} is not in this copy of the slate.`);
      case 'diagram': if (path in data.diagrams) return data.diagrams[path]; throw new Error('This diagram is not in this copy of the slate.');
      case 'write': throw new Error(saving);
      case 'tool': throw new Error('This copy of the slate is not open in Coord: it has no Coord tools.');
      case 'open': throw new Error('This copy of the slate is not open in Coord: it opens nothing else.');
    }
  };
  coordSlate.connect({
    slate: data.slate,
    request: answer,
    subscribe: () => () => undefined,
    diagramPanel: async () => {
      const panel = modules['@envsemble/coord-diagrams/react']?.DiagramPanel as coordSlate.DiagramPanelComponent | undefined;
      if (!panel) throw new Error('This diagram is not in this copy of the slate.');
      return panel;
    },
  });
  document.title = data.slate.title;
  let failure: string | null = null;
  let Component: React.ComponentType | null = null;
  try {
    Component = evaluateSlate(data.code, specifier => {
      const module = ready[specifier];
      if (!module) throw new Error(`${specifier} is not in this copy of the slate.`);
      return module;
    }, data.slate.name);
  } catch (error) { failure = error instanceof Error ? error.message : String(error); }

  const root = createRoot(document.getElementById('root')!);
  const scheme = window.matchMedia('(prefers-color-scheme: dark)');
  const exported = new Date(data.exportedAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
  const render = () => {
    const theme: ColorScheme = scheme.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    root.render(<Theme theme={theme} className="slate-theme">
      <div className="slate-export-note"><Text variant="body-sm">{data.slate.title} from {data.slate.work.title}, exported from Coord on {exported}. A copy to look at: nothing chosen here is saved.</Text></div>
      <Page className="slate-page">{failure || !Component ? <SlateFailed message={failure ?? 'This slate shows nothing.'} /> : <SlateBoundary build={0}><Component /></SlateBoundary>}</Page>
    </Theme>);
  };
  scheme.addEventListener('change', render);
  render();
}
