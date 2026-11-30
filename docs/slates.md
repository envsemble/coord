# Slates

A slate is a view an agent makes in a work item for its user: a choice between visual options, data worth seeing, a before and after. It is React code on Coord's own stack, and Coord builds it and shows it in place, beside the work item's files, so nothing is run by hand. The agent's guide is [the slate guide](../plugin/skills/coord/references/slates.md) in the coord skill; this page says how Coord runs slates.

Slates were called pages. A work item's `pages/<name>/` folder, starting from `page.tsx`, is still read as a slate: it opens, links, searches and checks as before, and nothing needs moving. Where a work item has both `slates/<name>` and `pages/<name>`, the one in `slates/` is the slate, and a link to `pages/<name>` opens it.

## In a work item

A slate is a folder of the work item's `slates/` folder, `slates/<name>/`, which holds:

- `slate.tsx` (or `slate.jsx`, `slate.ts`, `slate.js`), whose default export is the slate's component, and what it imports: components, CSS, JSON, text and images;
- the data it reads as it runs, and `choices.json`, the user's choices;
- `page.json`, where its agent says what it needs of the user: `{ "attention": "Pick a card layout" }`.

In Files, a slate's folder opens the slate, with the slate icon, and its chevron lists its files. A plan links a slate as it links a diagram (`[the card layouts](slates/card-layout)`): the link shows with the slate icon and opens the slate. Search finds a slate by its folder's name.

While a slate's `page.json` has an `attention`, the slate needs its user: the host reads it with the folder (it is in the snapshot's `attention`, by the slate's folder), and the window marks the slate with an amber dot in Files, on its plan links and on its folded folders, and lists it under the plan's title with what it waits on. `coord check` reports a `page.json` that is not an object with a text `attention`.

## Building and running

The Coord host of the slate's computer builds the slate with esbuild, from its folder, into one module. Imports of Coord's stack stay as they are, for the window to supply: React and React DOM, envUI (`@envsemble/envui`, its `code`, `markdown`, `diff` and `messages` entries, and its icons), the diagram viewer (`@envsemble/coord-diagrams/react`) and `@envsemble/coord-slate` (`@envsemble/coord-page`, its name before slates, still works). Any other import is refused, and the slate does not build.

The window runs the build in a frame of its own: `coord://page/page-frame.html`, an origin apart from the window's, which loads the stack's modules the build imports (each envUI icon is a module of its own), evaluates the build and renders its component inside envUI's theme. The frame reaches Coord only through a message port its window gives it, and the window answers its requests through the host:

- reading a file of the planning folder, and writing one (`project.write`, made with its folders, replaced whole);
- the Coord tools agents use, run in the project's planning folder (`project.tool`);
- a diagram of the work item, as Coord draws it.

When a file the slate is built from changes, the window builds it again and the frame shows the new build; a change to any other file is passed to the slate, whose `useFile`, `useJSON` and `useChoice` read again. A slate that does not build shows its problems in its place; one that throws shows its error in its frame. Neither affects the rest of the window.

`coord check`, and the hook after each edit, builds the slate a checked file belongs to and reports why it does not build.

## Choices

`useChoice` and `useChoices` save the user's choices in the slate's `choices.json`. As the user sends a message, the plugin's `SlateChoices` hook tells the agent the choices still open on the slates of the session's projects that changed since the session last heard, and to close each once it is settled (`"closed": true`, with an optional `"note"`). What a session has heard is kept in the home's `cache/slate-choices` (`cache/page-choices` before slates, still read).

## No guards

A slate is code the user's agents wrote for them, so Coord does not limit what it reaches:

- its frame may query any address (a dev server, an API, the internet) and load images and fonts from anywhere; it runs no other code than its build, and only a Coord window may frame it;
- it reads and writes any file of the planning folder, as Coord's readers reach them (no hidden or build folders), and runs the Coord tools.

On a paired computer the same holds: the slate is built by the host of the computer the project is on, its files and tools are that computer's, and the addresses it queries are reached from the computer that shows it. A planning folder that came from someone else can hold slates that run with this reach when opened.
