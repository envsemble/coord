// A work item's slates: views an agent makes in its `slates/` folder, one folder each, on Coord's
// stack. A slate's folder holds its source (an entry, `slate.tsx`, and whatever it imports) and its
// data. Coord builds the slate here, where its files are, and the window that shows it runs the
// build in a frame of its own, which supplies the stack (React, envUI, the diagram viewer and
// `@envsemble/coord-slate`), so a slate needs nothing installed.
//
// Slates were called pages: a work item's `pages/<name>/` folder, starting from `page.tsx`, is read
// as a slate too, so work from before the rename still opens, links, searches and checks. Where a
// work item has both `slates/<name>` and `pages/<name>`, the one in `slates/` wins.
import { open, readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

/** The folders of a work item that hold its slates, the current one first: `pages/` is the name from before slates. */
export const slateFolders = ['slates', 'pages'] as const;
/** The files a slate's folder may start from, in the order tried: `slate.*`, then the `page.*` of before. */
export const slateEntries = ['slate.tsx', 'slate.jsx', 'slate.ts', 'slate.js', 'page.tsx', 'page.jsx', 'page.ts', 'page.js'] as const;
/** The file a slate's choices are saved in, in its folder. */
export const choicesFile = 'choices.json';
/**
 * The file a page of before said what it needed of its user in: `{ "attention": "…" }`. Nothing
 * writes it any more (an agent asks through the work item's state, naming the slate); it is still
 * read, so old work shows what it asked.
 */
export const legacyPageFile = 'page.json';

/**
 * What a slate may import beyond its own files: Coord's stack, which the window supplies.
 * `@envsemble/coord-page` is `@envsemble/coord-slate`'s name from before.
 */
export const stackModule = /^(?:react(?:\/jsx-runtime|\/jsx-dev-runtime)?|react-dom(?:\/client)?|@envsemble\/envui(?:\/(?:code|markdown|diff|messages|icons\/[A-Za-z0-9]+))?|@envsemble\/coord-diagrams\/react|@envsemble\/coord-(?:slate|page))$/;
const stackNames = 'react, react-dom, @envsemble/envui (with its code, markdown, diff and messages entries and its icons), @envsemble/coord-diagrams/react and @envsemble/coord-slate';

/** The slate a planning-folder path is in, if any: its folder (`<work>/slates/<name>`, or `<work>/pages/<name>` from before), relative to the planning folder. */
export function slateOf(relative: string): string | null {
  const match = /^(.+?\/(?:slates|pages)\/[^/]+)(?:\/|$)/.exec(relative.split(path.sep).join('/'));
  return match ? match[1] : null;
}

/** Whether a name is hidden or a build's, which no reading of a planning folder goes into. */
const skipped = (name: string) => name.startsWith('.') || ['node_modules', '__pycache__', 'dist', 'build'].includes(name);

/** Whether `child` is inside `parent`, outside hidden and build folders: where a slate's files may be. */
function readable(parent: string, child: string) {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative) && !relative.split(path.sep).some(skipped);
}

export interface SlateProblem { file: string | null; line: number | null; column: number | null; text: string }
export type SlateBuild =
  | { ok: true; code: string; css: string; imports: string[]; inputs: string[] }
  | { ok: false; problems: SlateProblem[] };

async function isFile(file: string) {
  try { return (await stat(file)).isFile(); } catch { return false; }
}

/** The entry of a slate's folder (absolute), or null when it has none. */
export async function slateEntry(folder: string): Promise<string | null> {
  for (const name of slateEntries) if (await isFile(path.join(folder, name))) return path.join(folder, name);
  return null;
}

/** How much of a slate's entry is read for its title, and the longest title kept. */
const titleRead = 16_384, titleLimit = 120;
/**
 * The title a slate's source gives itself: `export const title = 'Choosing a saved card';` (a plain
 * string literal, in single, double or back quotes without `${`), or null when it gives none.
 */
export function titleIn(source: string): string | null {
  const match = /^[ \t]*export\s+const\s+title\s*(?::\s*string\s*)?=\s*(['"`])((?:\\.|(?!\1)[^\\\r\n])*)\1/m.exec(source);
  if (!match || (match[1] === '`' && match[2].includes('${'))) return null;
  const title = match[2].replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim();
  return title ? title.slice(0, titleLimit) : null;
}

/** The title a slate (its folder, absolute) gives itself in its entry's first 16 kB; null when it gives none or cannot be read. */
export async function slateTitle(folder: string): Promise<string | null> {
  const entry = await slateEntry(folder);
  if (!entry) return null;
  let file;
  try {
    file = await open(entry, 'r');
    const buffer = Buffer.alloc(titleRead);
    const { bytesRead } = await file.read(buffer, 0, titleRead, 0);
    return titleIn(buffer.subarray(0, bytesRead).toString('utf8'));
  } catch { return null; } finally { await file?.close(); }
}

/** A slate of a work item: its name (its folder's), and its folder relative to the work folder (`slates/<name>`, or `pages/<name>` from before). */
export interface SlateListing { name: string; folder: string }

/**
 * The slates among the folders given (relative paths below one root, such as a planning folder's
 * folders): each `<owner>/slates/<name>` and `<owner>/pages/<name>` whose owner is one of `owners`,
 * by owner, sorted by name, the one in `slates/` where both have a name.
 */
export function slatesAmong(folders: readonly string[], owners: readonly string[]): Map<string, SlateListing[]> {
  const known = new Set(owners);
  const found = new Map<string, Map<string, SlateListing>>();
  for (const folder of folders) {
    const match = /^(.+)\/(slates|pages)\/([^/]+)$/.exec(folder);
    if (!match || !known.has(match[1]) || match[3].startsWith('.')) continue;
    const [, owner, kind, name] = match;
    const named = found.get(owner) ?? new Map<string, SlateListing>();
    found.set(owner, named);
    if (kind === 'slates' || !named.has(name)) named.set(name, { name, folder: kind + '/' + name });
  }
  return new Map([...found].map(([owner, named]) => [owner, [...named.values()].sort((a, b) => a.name.localeCompare(b.name))]));
}

/**
 * Whether a folder (absolute) holds a file, at any depth, outside hidden and build folders and not
 * through a link: a folder of `slates/` (or `pages/`) is a slate when it does, as the planning
 * folder's reading lists its files (planningIndex.ts's slatesOf).
 */
async function holdsFile(folder: string): Promise<boolean> {
  let entries;
  try { entries = await readdir(folder, { withFileTypes: true }); } catch { return false; }
  for (const entry of entries) {
    if (skipped(entry.name) || entry.isSymbolicLink()) continue;
    if (entry.isFile() || (entry.isDirectory() && await holdsFile(path.join(folder, entry.name)))) return true;
  }
  return false;
}

/** The slates of a work folder (absolute), sorted by name: those in `slates/`, and the pages of before that none shadows; each a folder that holds a file. */
export async function listSlates(workFolder: string): Promise<SlateListing[]> {
  const folders: string[] = [];
  for (const kind of slateFolders) {
    let entries;
    try { entries = await readdir(path.join(workFolder, kind), { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) if (entry.isDirectory() && !skipped(entry.name) && await holdsFile(path.join(workFolder, kind, entry.name))) folders.push('work/' + kind + '/' + entry.name);
  }
  return slatesAmong(folders, ['work']).get('work') ?? [];
}

/**
 * What a page of before says in its `page.json`, or why it cannot be read: `attention` is what the
 * page waited on its user for, null when nothing. A folder without the file needs nothing.
 */
export async function readPageFile(folder: string): Promise<{ ok: true; attention: string | null } | { ok: false; problem: string }> {
  let text: string;
  try { text = await readFile(path.join(folder, legacyPageFile), 'utf8'); } catch { return { ok: true, attention: null }; }
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (error) { return { ok: false, problem: `${legacyPageFile} is not JSON: ${(error as Error).message}` }; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, problem: `${legacyPageFile} is an object, such as { "attention": "Pick a layout" }.` };
  const attention = (value as { attention?: unknown }).attention;
  if (attention !== undefined && attention !== null && typeof attention !== 'string') return { ok: false, problem: `${legacyPageFile}: "attention" is the text of what the page needs of its user, or null.` };
  return { ok: true, attention: typeof attention === 'string' && attention.trim() ? attention.trim().slice(0, 500) : null };
}

/**
 * What the slates still ask of their user in a `page.json` from before, by the slate's folder
 * (relative to the planning folder). `folders` are the planning folder's folders, `works` its work
 * items' paths.
 */
export async function legacyAttention(root: string, folders: readonly string[], works: readonly string[]): Promise<Record<string, string>> {
  const slates = [...slatesAmong(folders, works)].flatMap(([owner, listed]) => listed.map(slate => owner + '/' + slate.folder));
  const result: Record<string, string> = {};
  await Promise.all(slates.map(async slate => {
    const read = await readPageFile(path.join(root, ...slate.split('/')));
    if (read.ok && read.attention) result[slate] = read.attention;
  }));
  return result;
}

type Esbuild = typeof import('esbuild');
let loaded: Promise<Esbuild> | null = null;
// Loaded on first use: most commands and most of the host never build a slate.
const esbuild = () => loaded ??= import('esbuild');

/**
 * Build the slate in `folder` (absolute; `root` is the planning folder, which problems and inputs
 * are relative to). The result is one CommonJS module, whose imports of the stack stay
 * `require` calls for the frame to answer (`imports` lists them), with the CSS it imports, and the
 * files it was built from (`inputs`). A slate that does not build gives its problems instead.
 */
export async function buildSlate(root: string, folder: string): Promise<SlateBuild> {
  const relative = (file: string) => path.relative(root, path.resolve(folder, file)).split(path.sep).join('/');
  // A slate and everything it builds from are files of the planning folder, as Coord's readers reach them.
  const resolvedRoot = await realpath(root);
  const resolvedFolder = await realpath(folder).catch(() => null);
  if (!resolvedFolder || !readable(resolvedRoot, resolvedFolder)) return { ok: false, problems: [{ file: relative('.'), line: null, column: null, text: 'A slate is a folder inside the planning folder.' }] };
  const entry = await slateEntry(folder);
  if (!entry) return { ok: false, problems: [{ file: relative('.'), line: null, column: null, text: `A slate starts from ${slateEntries[0]} in its folder (or ${slateEntries.slice(1, 4).join(', ')}), exporting its component as the default.` }] };
  const { build } = await esbuild();
  const refused: SlateProblem[] = [];
  try {
    const result = await build({
      entryPoints: [entry], absWorkingDir: folder, bundle: true, write: false, outdir: 'out', format: 'cjs', platform: 'browser', target: 'es2022',
      jsx: 'automatic', sourcemap: 'inline', sourcesContent: true, metafile: true, logLevel: 'silent', charset: 'utf8',
      loader: { '.json': 'json', '.css': 'css', '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.gif': 'dataurl', '.webp': 'dataurl', '.md': 'text', '.txt': 'text', '.csv': 'text', '.puml': 'text' },
      plugins: [{
        name: 'coord-stack',
        setup(builder) {
          // Bare imports are the stack's, which the frame supplies, and nothing else.
          builder.onResolve({ filter: /^[^./]/ }, args => {
            if (path.isAbsolute(args.path) || /^[a-zA-Z]:/.test(args.path)) return undefined;
            if (stackModule.test(args.path)) return { path: args.path, external: true };
            refused.push({ file: relative(args.importer), line: null, column: null, text: `'${args.path}' is not part of Coord's stack: a slate imports only ${stackNames}, and its own files.` });
            return { path: args.path, external: true };
          });
          // Files only from the planning folder: what a slate imports is sent to the window that shows it.
          builder.onLoad({ filter: /.*/ }, async args => {
            const resolved = await realpath(args.path).catch(() => args.path);
            if (readable(resolvedRoot, resolved)) return undefined;
            const named = path.relative(root, args.path);
            return { errors: [{ text: `${path.isAbsolute(named) || named.startsWith('..') ? 'A file outside the planning folder' : named.split(path.sep).join('/')} is not one of the planning folder's files: a slate imports only files of the planning folder.` }] };
          });
        },
      }],
    });
    if (refused.length) return { ok: false, problems: refused };
    const output = (extension: string) => result.outputFiles.find(file => file.path.endsWith(extension))?.text ?? '';
    const meta = result.metafile!;
    const imports = new Set<string>();
    for (const out of Object.values(meta.outputs)) for (const item of out.imports) if (item.external) imports.add(item.path);
    const inputs = Object.keys(meta.inputs).map(input => relative(input));
    return { ok: true, code: output('.js'), css: output('.css'), imports: [...imports].sort(), inputs };
  } catch (error) {
    const errors = (error as { errors?: { text: string; location?: { file: string; line: number; column: number } | null }[] }).errors;
    if (!errors?.length) throw error;
    return { ok: false, problems: errors.map(item => ({ file: item.location ? relative(item.location.file) : null, line: item.location?.line ?? null, column: item.location ? item.location.column + 1 : null, text: item.text })) };
  }
}

/**
 * What the work items' slates ask of their user, by the slate's folder (relative to the planning
 * folder): a work item that is the user's turn at a slate (its state's `slate`) asks with its state's
 * note there; one whose state names no slate keeps what its slates' `page.json` from before slates
 * asked (`legacy`, from legacyAttention), so old work still shows what it asked.
 */
export function slateAsks(work: readonly { path: string; state?: { kind: string; note: string | null; slate?: string | null } | null; slates?: readonly { name: string; path: string }[] }[], legacy: Readonly<Record<string, string>>): Record<string, string> {
  const asks: Record<string, string> = {};
  for (const item of work) {
    const named = item.state?.kind === 'your_turn' ? item.state.slate : null;
    const slate = named ? item.slates?.find(each => each.name === named) : undefined;
    if (named) {
      if (slate) asks[slate.path] = item.state?.note ?? 'Needs you';
      continue;
    }
    for (const [folder, text] of Object.entries(legacy)) if (folder.startsWith(item.path + '/')) asks[folder] = text;
  }
  return asks;
}
