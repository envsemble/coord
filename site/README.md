# Coord's website

The page at coord.envsemble.com: one centred column with what Coord is, a download button for Windows and one for Linux under a Stable or Nightly switch (the newest build of each), and what Coord does, a feature at a time under its screenshot, from the current app (`src/screenshots/`). It is a static page built with Vite, React and envUI: envUI's components, tokens, type and dark theme, and `npm run lint` holds it to envUI's ESLint and Stylelint rules as it does the app. It asks GitHub for the newest releases of `envsemble/coord` in the visitor's browser (`src/releases.ts`), so a new release needs no new build of the site.

Behind the heading lies a field of the logo's cube that moves as water does (`src/HeroField.tsx`): now and then something drops into it and a ring of cubes runs out in the app's green for an agent at work, and the cubes under the visitor's pointer rise into a hill in its amber for Your turn; a press or a tap drops a ring too. `src/field.ts` is the simulation, as plain numbers with its tests, and `src/heroField.ts` draws it with one WebGL fragment shader in the page's own envUI colours, only while the hero is on screen. A visitor who asked for reduced motion gets one still frame, and without WebGL (or with only a software renderer) the page is the same without the field.

A link to work is this page too, at `/open`: `coord.envsemble.com/open#coord/0032-2` shows the home page, which writes `coord://open/coord/0032-2` from what follows the `#` and goes there, so the installed app (which is registered for that link) opens the work. One line above the heading says what the link opens, with the link again (`useLinkedWork` in `src/App.tsx`). Someone without Coord is where they need to be: at what Coord is and its download buttons. Nothing runs on a server, and what follows the `#` never leaves the browser. The link's rules are the app's own (`packages/coord/src/planning/work/links.ts`). On a phone or a Mac, where Coord has no build, the page asks no app and says where the link opens; a project whose name is not one plain word is shown by its number alone (`src/shown.ts`), so the page never repeats a sentence a link's writer put there.

## Run it locally

From the repository's root, after `npm ci`:

- `npm run dev:site` serves it at `http://127.0.0.1:5180/` and reloads as you edit.
- `npm run build --workspace @envsemble/coord-site` builds it into `site/dist/`; `npm run preview --workspace @envsemble/coord-site` serves that build at `http://127.0.0.1:4180/`.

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
