// Builds Coord's website into dist/: static files any host serves (Cloudflare Pages, for
// coord.envsemble.com). The page asks GitHub for the newest builds in the visitor's browser, so a new
// release needs no new build of the site. Beside it, /open is the page that forwards a link to work
// to the app (open.html); it shares the link's rules with the app (packages/coord), read from the
// repository beside this folder.
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** A build writes a page's script tag afresh and keeps only what it knows: the link page's gets `blocking="render"` back, so a browser that can hold its first drawing for the script does. The development server serves the tag as open.html has it. */
const holdDrawing: Plugin = {
  name: 'coord-hold-drawing',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, context) {
      if (!context.path.endsWith('open.html')) return html;
      const tag = '<script type="module" crossorigin';
      // A Vite that writes the tag another way would drop the attribute without a word.
      if (!html.includes(tag)) throw new Error('open.html: the script tag to mark with blocking="render" was not found');
      return html.replace(tag, '<script type="module" blocking="render" crossorigin');
    },
  },
};

export default defineConfig({
  plugins: [react(), holdDrawing],
  // No polyfill for preloading modules: every browser the site supports preloads them itself, and the link page's script stays one file.
  build: { modulePreload: { polyfill: false }, rollupOptions: { input: { main: path.resolve(import.meta.dirname, 'index.html'), open: path.resolve(import.meta.dirname, 'open.html') } } },
  server: { port: 5180, host: '127.0.0.1' },
  preview: { port: 4180, host: '127.0.0.1' },
});
