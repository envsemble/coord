// The stack an exported slate runs on (exportSlate.ts), built with the app into out/slate-stack:
// each module of Coord's stack a slate may import, as an entry of its own, sharing their common
// code in chunks so one React and one envUI serve them all, with each entry's styles beside it and
// fonts inlined; envUI's icons as one module of named exports, so an export keeps only the icons
// its slate imports; and the runtime that runs an exported slate (src/slate/exportRuntime.tsx).
// An export bundles just the entries its slate imports into one script, with the same esbuild
// that builds slates. Built by the renderer's build (electron.vite.config.ts), never at run time.
import { createRequire } from 'node:module';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { stackEntries, stackManifest, type StackManifest } from './stack.ts';

/** Build the stack into `outDir` (emptied first), from the app's folder (`appRoot`) and its dependencies. */
export async function buildSlateStack(outDir: string, appRoot = path.resolve(import.meta.dirname, '../..')): Promise<void> {
  const resolve = createRequire(path.join(appRoot, 'package.json'));
  const packageDirectory = (name: string) => path.dirname(resolve.resolve(name + '/package.json'));
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const result = await build({
    entryPoints: { ...Object.fromEntries(Object.keys(stackEntries).map(name => [name, 'stack:' + name])), icons: 'stack:icons', runtime: path.join(appRoot, 'src', 'slate', 'exportRuntime.tsx') },
    absWorkingDir: appRoot, outdir: outDir, entryNames: '[name]', chunkNames: 'chunks/[name]-[hash]',
    bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'es2022', jsx: 'automatic',
    minify: true, charset: 'utf8', metafile: true, write: true, logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    // One React for envUI, the diagram viewer and the slate, wherever a linked envUI resolves its own.
    alias: { react: packageDirectory('react'), 'react-dom': packageDirectory('react-dom') },
    loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
    plugins: [{
      name: 'slate-stack',
      setup(builder) {
        builder.onResolve({ filter: /^stack:/ }, args => ({ path: args.path.slice('stack:'.length), namespace: 'stack' }));
        // Each module of the stack as one namespace, the way a slate's require receives it.
        builder.onLoad({ filter: /.*/, namespace: 'stack' }, args => ({
          resolveDir: appRoot, loader: 'js',
          contents: args.path === 'icons' ? "export * from '@envsemble/envui/icons/index';"
            : `import * as module from ${JSON.stringify(stackEntries[args.path])};${args.path === 'coord-diagrams' ? " import '@envsemble/coord-diagrams/embedded.css';" : ''}\nexport default module;`,
        }));
      },
    }],
  });
  // Each entry's styles: its own, and those of the chunks it loads when asked (a dynamic import),
  // which come apart from it; an export bundles those chunks into its one script.
  const outputs = result.metafile.outputs;
  const relative = (file: string) => path.relative(outDir, path.resolve(appRoot, file)).split(path.sep).join('/');
  const reached = (file: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(file) || !outputs[file]) return seen;
    seen.add(file);
    for (const item of outputs[file].imports) if (item.kind === 'import-statement' || item.kind === 'dynamic-import') reached(item.path, seen);
    return seen;
  };
  const styles: StackManifest['styles'] = {};
  const names = new Set([...Object.keys(stackEntries), 'icons', 'runtime']);
  for (const file of Object.keys(outputs)) {
    if (path.dirname(path.resolve(appRoot, file)) !== path.resolve(outDir) || !names.has(path.basename(file, '.js'))) continue;
    const sheets = [...reached(file)].map(each => outputs[each].cssBundle).filter((sheet): sheet is string => Boolean(sheet));
    if (sheets.length) styles[path.basename(file, '.js')] = [...new Set(sheets)].map(relative);
  }
  await writeFile(path.join(outDir, stackManifest), JSON.stringify({ styles } satisfies StackManifest, null, 2) + '\n');
}
