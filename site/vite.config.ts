// Builds Coord's website into dist/: static files any host serves (Cloudflare Pages, for
// coord.envsemble.com). The page asks GitHub for the newest builds in the visitor's browser, so a new
// release needs no new build of the site. A link to work is the same page at /open, which the host
// serves for any address it has no file for; the page shares the link's rules with the app
// (packages/coord), read from the repository beside this folder.
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { siteTheme } from './src/theme.ts';

/** envUI's theme startup script in the head, so the first paint is already dark. */
function themeStartup(): Plugin {
  return {
    name: 'coord-site-theme-startup',
    async transformIndexHtml() {
      const { createThemeBootstrapScript } = await import('@envsemble/envui/theme-bootstrap');
      return [{ tag: 'script', children: createThemeBootstrapScript(siteTheme, { preference: 'dark' }), injectTo: 'head-prepend' }];
    },
  };
}

export default defineConfig({
  plugins: [react(), themeStartup()],
  server: { port: 5180, host: '127.0.0.1' },
  preview: { port: 4180, host: '127.0.0.1' },
});
