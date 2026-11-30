# Coord's website

The page at coord.envsemble.com: one centred column with what Coord is, a download button for Windows and one for Linux under a Stable or Nightly switch (the newest build of each), and what Coord does, a feature at a time under its screenshot, from the current app in both themes (`src/screenshots/`). It is a static page built with Vite, React and envUI: envUI's components, tokens, type and theme, light or dark as the visitor's system is until they choose in the header, and `npm run lint` holds it to envUI's ESLint and Stylelint rules as it does the app. It asks GitHub for the newest releases of `envsemble/coord` in the visitor's browser (`src/releases.ts`), so a new release needs no new build of the site.

A link to work is this page too, at `/open`: `coord.envsemble.com/open#coord/0032-2` shows the home page, which writes `coord://open/coord/0032-2` from what follows the `#` and goes there, so the installed app (which is registered for that link) opens the work. One line above the heading says what the link opens, with the link again (`useLinkedWork` in `src/App.tsx`). Someone without Coord is where they need to be: at what Coord is and its download buttons. Nothing runs on a server, and what follows the `#` never leaves the browser. The link's rules are the app's own (`packages/coord/src/planning/work/links.ts`). On a phone or a Mac, where Coord has no build, the page asks no app and says where the link opens; a project whose name is not one plain word is shown by its number alone (`src/shown.ts`), so the page never repeats a sentence a link's writer put there.

## Run it locally

From the repository's root, after `npm ci`:

- `npm run dev:site` serves it at `http://127.0.0.1:5180/` and reloads as you edit.
- `npm run build --workspace @envsemble/coord-site` builds it into `site/dist/`; `npm run preview --workspace @envsemble/coord-site` serves that build at `http://127.0.0.1:4180/`.

## Retake the screenshots

`scripts/screenshots.mts` takes them from the current app, on the e2e fixture's Northwind project: one plan moved through Draft, Ready, Working and Your turn with Coord's own command, statistics and a proposal, light and dark, with the Stable and the Nightly title bar, at a desktop's and a phone's width. It writes the frames and where each stage changed (`src/screenshots/stage-boxes.json`), the README's images in `assets/` and the link preview (`public/og.png`). From `app/`, after `npx electron-vite build`:

```sh
COORD_E2E_UNPACKAGED=1 node ../site/scripts/screenshots.mts
```

## Deploy it

The site is a Cloudflare Worker that serves only the static files in `site/dist/` (`site/wrangler.jsonc`), at its custom domain `coord.envsemble.com`. In Cloudflare, **Workers & Pages › Create › Import a repository**, choose `envsemble/coord` and set:

| Setting              | Value                                                       |
| -------------------- | ----------------------------------------------------------- |
| Production branch    | `main`                                                      |
| Root directory       | `/` (the repository's root, for the workspace)              |
| Build command        | `npm ci && npm run build --workspace @envsemble/coord-site` |
| Deploy command       | `npx wrangler deploy --config site/wrangler.jsonc`          |
| Environment variable | `NODE_VERSION=24`                                           |

The first deploy adds the custom domain itself (envsemble.com's DNS is on Cloudflare). A new release needs no new deploy: the page reads the releases in the visitor's browser.
