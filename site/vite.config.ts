// Builds Coord's website into dist/: static files any host serves (Cloudflare Pages, for
// coord.envsemble.com). The page asks GitHub for the newest builds in the visitor's browser, so a new
// release needs no new build of the site. A link to work is the same page at /open, which the host
// serves for any address it has no file for; the page shares the link's rules with the app
// (packages/coord), read from the repository beside this folder.
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { siteTheme, siteThemeStorage } from './src/theme.ts';

/** envUI's theme startup script in the head, so a dark visitor's first paint is dark, not a flash of light. */
function themeStartup(): Plugin {
  return {
    name: 'coord-site-theme-startup',
    async transformIndexHtml() {
      const { createStoredThemeBootstrapScript } = await import('@envsemble/envui/theme-storage');
      return [{ tag: 'script', children: createStoredThemeBootstrapScript(siteTheme, siteThemeStorage), injectTo: 'head-prepend' }];
    },
  };
}

export default defineConfig({
  plugins: [react(), themeStartup()],
  server: { port: 5180, host: '127.0.0.1' },
  preview: { port: 4180, host: '127.0.0.1' },
});
