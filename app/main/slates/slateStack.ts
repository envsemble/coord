// The stack an exported slate runs on (exportSlate.ts), built with the app into out/slate-stack:
// each module of Coord's stack a slate may import, as an entry of its own, sharing their common
// code in chunks so one React and one envUI serve them all, with each entry's styles beside it and
// fonts inlined; envUI's icons as one module of named exports, so an export keeps only the icons
// its slate imports; the runtime that runs an exported slate (src/slate/exportRuntime.tsx); and the
// styles of all of them as one sheet (stack.ts, stackStyles).
// An export bundles just the entries its slate imports into one script, with the same esbuild
// that builds slates. Built by the renderer's build (electron.vite.config.ts), never at run time.
import { createRequire } from 'node:module';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build, type BuildOptions } from 'esbuild';
import { stackEntries, stackStyles } from './stack.ts';

/** Build the stack into `outDir` (emptied first), from the app's folder (`appRoot`) and its dependencies. */
export async function buildSlateStack(outDir: string, appRoot = path.resolve(import.meta.dirname, '../..')): Promise<void> {
  const resolve = createRequire(path.join(appRoot, 'package.json'));
  const packageDirectory = (name: string) => path.dirname(resolve.resolve(name + '/package.json'));
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const runtime = path.join(appRoot, 'src', 'slate', 'exportRuntime.tsx').split(path.sep).join('/');
  const shared = {
    absWorkingDir: appRoot, bundle: true, platform: 'browser', target: 'es2022', jsx: 'automatic', minify: true, charset: 'utf8', logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    // One React for envUI, the diagram viewer and the slate, wherever a linked envUI resolves its own.
    alias: { react: packageDirectory('react'), 'react-dom': packageDirectory('react-dom') },
    loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
    plugins: [{
      name: 'slate-stack',
      setup(builder) {
        builder.onResolve({ filter: /^stack:/ }, args => ({ path: args.path.slice('stack:'.length), namespace: 'stack' }));
        // Each module of the stack as one namespace, the way a slate's require receives it; `all`, every one of them.
        builder.onLoad({ filter: /.*/, namespace: 'stack' }, args => ({
          resolveDir: appRoot, loader: 'js',
          contents: args.path === 'all' ? [...Object.keys(stackEntries).map(name => 'stack:' + name), runtime].map(module => `import ${JSON.stringify(module)};`).join('\n')
            : args.path === 'icons' ? "export * from '@envsemble/envui/icons/index';"
            : `import * as module from ${JSON.stringify(stackEntries[args.path])};${args.path === 'coord-diagrams' ? " import '@envsemble/coord-diagrams/embedded.css';" : ''}\nexport default module;`,
        }));
      },
    }],
  } satisfies BuildOptions;
  await build({
    ...shared, entryPoints: { ...Object.fromEntries(Object.keys(stackEntries).map(name => [name, 'stack:' + name])), icons: 'stack:icons', runtime },
    outdir: outDir, entryNames: '[name]', chunkNames: 'chunks/[name]-[hash]', splitting: true, format: 'esm', write: true,
  });
  // The styles: one bundle of the whole stack's, in place of each entry's, which all repeat envUI's.
  const styles = await build({ ...shared, entryPoints: { stack: 'stack:all' }, outdir: outDir, format: 'esm', write: false });
  for (const file of await readdir(outDir, { recursive: true })) if (file.endsWith('.css')) await rm(path.join(outDir, file));
  await writeFile(path.join(outDir, stackStyles), styles.outputFiles.find(file => file.path.endsWith('.css'))?.text ?? '');
}
