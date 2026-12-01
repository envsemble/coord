# Slates

A slate is a view you make in a work item for the user to look at or decide with: a choice between visual options, data worth seeing, a before and after. Coord builds it and shows it in place, beside the work item's files, so the user runs nothing. Most work needs none. The user may call it an app, a dashboard or a page.

## When to make one

Make a slate when it clearly helps, without asking first, and say it is there:

- the user is deciding something visual (layouts, palettes, wording, which of several options);
- there is data the user should see rather than read about (measurements, a comparison across runs, a before and after);
- you need answers you will act on: a slate can collect them as choices;
- you report on work for the user to review: what was built and how it was proved, with screenshots, scores or measurements. Make it a slate on the work item it reports on (the first part's, or each part's own), not a page published anywhere else, such as a hosted artifact or an HTML file in a temporary folder: there it is cut off from the work, and the user has to be told where it is.

A plan, a table or a diagram does the job more often. Make no slate for something one sentence says.

## Where it goes

A slate is a folder in the work item's `slates/` folder, named for what it shows (`slates/card-layout`). It holds:

- `slate.tsx`, which exports the slate's React component as its default (`slate.jsx`, `slate.ts` or `slate.js` do too), and its title as a plain string, `export const title = 'Choosing a card layout';`, which Coord shows for it (without one, the folder's name);
- whatever else it imports: other components, styles (`.css`), data (`.json`, `.csv`, `.md`, images);
- data it reads as it runs, and `choices.json`, where it saves the user's choices.

Keep the data in files apart from the code, so you can update it without touching the slate, and the slate shows the same thing when opened again later. Link the slate from the plan where it matters, as a diagram is linked: `[the card layouts](slates/card-layout)`. Coord shows the link as a slate and opens it in place.

Slates were called pages: work from before has `pages/<name>/` folders starting from `page.tsx`. They still work as they are, so leave them; make new ones in `slates/`.

Coord builds the slate after each edit, as it checks diagrams, and tells you what is wrong. An open slate updates as you change it; a file it only reads, it reads again.

## The stack

A slate imports only Coord's stack, which Coord supplies, and its own files:

- `react` and `react-dom`;
- envUI, the design system Coord is built with: `@envsemble/envui`, its `code`, `markdown`, `diff` (before and after for text and code) and `messages` entries, and its icons (`import { IconAdd } from '@envsemble/envui/icons/Add'`);
- `@envsemble/coord-diagrams/react`, the diagram viewer, though `Diagram` below is simpler;
- `@envsemble/coord-slate`, below.

Use envUI's components, tokens and icons for everything, as Coord does: the slate then looks like Coord, in its light and dark themes. Its documentation is in `references/envui/` beside this guide when Coord installed the plugin (in a checkout of Coord, `node_modules/@envsemble/envui/docs/`): start at `index.md`, and copy from `examples/`. The slate is already inside envUI's theme and page: the gutters and centred column of Coord's own pages, so it adds no padding or width of its own around itself. Style its layout with envUI's tokens (`var(--env-space-4)`), not literal colours.

## @envsemble/coord-slate

Paths are relative to the slate's folder, or to the planning folder when they start with `/`. (`@envsemble/coord-page`, its name before slates, still works.)

- `slate`: the slate's `name`, `title`, `folder`, `work` (`id`, `title`, `path`) and `project`.
- `read(path)`, `readJSON(path)`, `write(path, text)`, `writeJSON(path, value)`: files anywhere in the planning folder.
- `url(path)`: an address for a file of the planning folder, for an image to load as it is (`<img src={url('../../references/shot.webp')} />`); importing it bundles it into the slate instead.
- `useFile(path)`, `useJSON(path)`: a file as `{ value, error, loading }`, read again when it changes.
- `tool(name, input)`: the Coord tools you use (`work_status`, `step`, `work_search` and the rest), with the same input; a refusal throws.
- `Diagram`: a diagram of the work item, as Coord draws it: `<Diagram path="../../diagrams/orders.puml" height="32rem" />`.
- `useChoice(key)`: `{ value, closed, note, choose(value) }`, one choice the user makes; `useChoices()` gives them all.
- `open(path)`: open a file, diagram or slate of the planning folder in Coord.

A slate may also query anything else, such as a dev server or an API, with `fetch`. Prefer data in its files: it opens the same on every computer and later.

## Choices

`choose` saves a choice in the slate's `choices.json`, keyed by what was asked:

```json
{ "layout": { "value": "tiles", "chosenAt": "2026-11-13T10:00:00Z" } }
```

Coord tells you of new choices with the user's next message. Act on them as the work needs. Once a choice is settled, close it: add `"closed": true` to it, with a short `"note"` when the slate should say why, so the slate reads as decided and the choice can't change. Show a closed choice as settled on the slate (`closed` from `useChoice`). Record what was decided in the plan as you would any decision; the slate is not the record.

## Asking for the user

A slate has no ask of its own: when it waits on the user (a choice to make, something to review), it is their turn on the work item. Set it with `state`: `your_turn`, a note of what they are to do, and the slate's name (its folder in `slates/`) as `slate`:

```json
{ "work": "work-0012", "kind": "your_turn", "note": "Pick how a customer chooses a saved card", "slate": "card-picker" }
```

Coord shows the ask on the hub like any other, offers the slate by its title beside the note (so the note need not name it), and marks the slate in Files and on its links. Your next state clears it, so set the next one as soon as the user answered, usually once you closed its choices. A slate only to look at needs no ask.

Old work may have a `page.json` with `attention` in a page's folder, from before slates. Coord still shows it while the state names no slate; don't write one, and when you next ask on that work, use `state` with `slate` (you may delete the old `page.json` then).

## Sharing a slate

The user can export a slate from Coord as one HTML file that opens offline for someone outside Coord. It shows the slate as it is, from the files it read and its folder's data files, without the Coord tools and without saving choices: keep what a slate shows in its own files, and it exports whole.

## A slate that fails

A slate that does not build shows why in its place, and one that throws shows its error; the rest of Coord carries on. When Coord's envUI changes, `coord check` flags a slate that no longer builds: bring it up to date when it is next needed.
