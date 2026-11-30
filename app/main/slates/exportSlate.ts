// A slate exported as one HTML file, for someone outside Coord: its build, as the slate's host
// built it, bundled with the parts of Coord's stack it imports (out/slate-stack, slateStack.ts) by
// the esbuild that builds slates, and the files it read, its choices and the diagrams it showed, as
// they were. Its script and styles are inline, fonts and images inline in them, and its content
// security policy lets it fetch nothing: it opens from disk, offline, in any browser.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { stackManifest, stackPlace, type StackManifest } from './stack.ts';

/** What the page holds besides the stack: the slate as the frame knew it, its build and what it read. */
export interface SlateExport {
  slate: { name: string; folder: string; work: { id: string; title: string; path: string }; project: { id: string; name: string } };
  build: { code: string; css: string; imports: string[] };
  files: Record<string, string>;
  diagrams: Record<string, unknown>;
  exportedAt: string;
}

/** An exported page fetches nothing and runs only its own inline script, which evaluates the slate's build. */
export const exportPolicy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

export class SlateExportError extends Error {}

/** A build's inline source map, which carries the slate's sources: not for someone outside Coord. */
const sourceMap = /\n?\/[/*]# sourceMappingURL=data:[^\n]*$/;

/** The slate as one HTML file, from the stack in `stackDirectory`. */
export async function exportSlate(stackDirectory: string, input: SlateExport): Promise<string> {
  let manifest: StackManifest;
  try { manifest = JSON.parse(await readFile(path.join(stackDirectory, stackManifest), 'utf8')) as StackManifest; }
  catch { throw new SlateExportError('This build of Coord has no stack to export slates with.'); }
  const entries = new Set(['runtime']);
  const imports: string[] = [], modules: string[] = [];
  const specifiers = [...input.build.imports];
  // A slate that shows a diagram (coord-slate's Diagram) needs the viewer, though it does not import it.
  if (Object.keys(input.diagrams).length && !specifiers.includes('@envsemble/coord-diagrams/react')) specifiers.push('@envsemble/coord-diagrams/react');
  for (const [index, specifier] of specifiers.entries()) {
    const place = stackPlace(specifier);
    if (!place) throw new SlateExportError(`This slate imports ${specifier}, which an exported slate can't carry yet.`);
    if ('runtime' in place) continue;
    if ('icon' in place) {
      entries.add('icons');
      imports.push(`import { ${place.icon} as m${index} } from './icons.js';`);
      modules.push(`${JSON.stringify(specifier)}: { ${place.icon}: m${index} }`);
    } else {
      entries.add(place.entry);
      imports.push(`import m${index} from './${place.entry}.js';`);
      modules.push(`${JSON.stringify(specifier)}: m${index}`);
    }
  }
  let script: string;
  try {
    const bundled = await build({
      stdin: { contents: [`import { start } from './runtime.js';`, ...imports, `start({ ${modules.join(', ')} });`].join('\n'), resolveDir: stackDirectory, sourcefile: 'slate-export.js', loader: 'js' },
      bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true, charset: 'utf8', write: false, logLevel: 'silent',
    });
    script = bundled.outputFiles[0].text;
  } catch (error) {
    const first = (error as { errors?: { text: string }[] }).errors?.[0]?.text;
    throw new SlateExportError('This slate could not be exported: ' + (first ?? (error as Error).message));
  }
  const sheets = [...new Set([...entries].flatMap(entry => manifest.styles[entry] ?? []))];
  const styles = await Promise.all(sheets.map(file => readFile(path.join(stackDirectory, file), 'utf8')));
  const css = mergeStyles([...styles, input.build.css.replace(sourceMap, '')]);
  const data = { slate: input.slate, code: input.build.code.replace(sourceMap, ''), files: input.files, diagrams: input.diagrams, exportedAt: input.exportedAt };
  return slatePage(input.slate.name, css, script, Buffer.from(JSON.stringify(data), 'utf8').toString('base64'));
}

/**
 * Style sheets as one, each top-level rule (or at-rule with its block) once: the stack's entries
 * each carry the styles of the envUI they share, which would otherwise come several times over.
 */
export function mergeStyles(sheets: string[]): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const sheet of sheets) {
    let depth = 0, start = 0, quote: string | null = null;
    for (let index = 0; index < sheet.length; index++) {
      const character = sheet[index];
      if (quote) { if (character === '\\') index++; else if (character === quote) quote = null; continue; }
      if (character === '"' || character === "'") quote = character;
      else if (character === '{') depth++;
      else if (character === '}' || (character === ';' && depth === 0)) {
        if (character === '}') depth--;
        if (depth > 0) continue;
        const block = sheet.slice(start, index + 1).trim();
        start = index + 1;
        if (block && !seen.has(block)) { seen.add(block); kept.push(block); }
      }
    }
    const rest = sheet.slice(start).trim();
    if (rest && !seen.has(rest)) { seen.add(rest); kept.push(rest); }
  }
  return kept.join('\n');
}

const escapeHTML = (text: string) => text.replace(/[&<>"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);
/** Text inside a script or style element, kept from ending it early. */
const inElement = (text: string, element: 'script' | 'style') => text.replace(new RegExp('</(' + element + ')', 'gi'), '<\\/$1').replace(/<!--/g, '<\\!--');

/** The page: its policy, the stack's and the slate's styles, the slate's data and the script that runs it. */
function slatePage(name: string, css: string, script: string, data: string) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${exportPolicy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Coord">
<title>${escapeHTML(name)}</title>
<style>${inElement(css, 'style')}</style>
</head>
<body>
<div id="root"></div>
<script type="application/json" id="coord-slate-data">${data}</script>
<script>${inElement(script, 'script')}</script>
</body>
</html>
`;
}
