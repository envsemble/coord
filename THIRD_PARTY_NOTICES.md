# Third-party sources

Coord's grammar for its subset of PlantUML (`packages/diagrams/lib/plantuml/plantuml.peggy`) is derived from the PlantUML grammar of [plantuml-parser](https://github.com/Enteee/plantuml-parser) 0.4.0 by Ente and its contributors, under the Apache License 2.0; the grammar keeps its notice, and the license text is in packages/diagrams/licenses/plantuml-parser-LICENSE. [Peggy](https://github.com/peggyjs/peggy) 5.1.0 (MIT) generates the committed parser from it during development and is not needed at runtime. PlantUML itself is neither bundled nor required; an optional test checks diagrams with a PlantUML jar the developer supplies. ELK supplies build-time routing under its upstream EPL 2.0 license, distributed with the npm dependency.

React and React DOM 19.3.0 are bundled into offline HTML under their MIT licenses. Full license text remains embedded in the HTML, with copies in packages/diagrams/licenses/. The reusable React module uses peer dependencies instead of bundling another React runtime.

The interface is built on envUI (`@envsemble/envui`), Envsemble's own component library (MIT). It brings [Base UI](https://github.com/mui/base-ui) and Floating UI (MIT), Google's [Material Symbols](https://github.com/google/material-design-icons) (Apache 2.0) and the [Inter](https://github.com/rsms/inter) font (SIL Open Font License 1.1); their notices ship in envUI's package, and the offline diagram files embed them.

The `coord-grill` skill's interview and domain-modeling methods are adapted from Matt Pocock's [skills](https://github.com/mattpocock/skills) and keep their [MIT license](plugin/skills/coord-grill/references/LICENSE).

The website (`site/`) is set in [Geist](https://github.com/vercel/geist-font), from `@fontsource-variable/geist` 5.3.0 under the SIL Open Font License 1.1, served with the site; the license text ships in the package.

The interface icons are envUI's Material Symbols. The reusable viewer imports them from envUI; the offline build bundles the icons it uses. No icon or font service or CDN is required.

The AI providers' marks beside model names in the app's statistics (Claude's spark for Anthropic, the OpenAI blossom, the Gemini sparkle, Mistral AI's M and the DeepSeek whale) are SVG paths from [Simple Icons](https://github.com/simple-icons/simple-icons) under CC0 1.0: release 16.35.0, and 15.22.0 for OpenAI's, the last release that included it. Only the path data is copied, in `app/src/ui/ModelName.tsx`. The marks are trademarks of their owners and only identify their models; showing them implies no endorsement or affiliation.

Vite 8.3.7 and its React plugin 6.1.2 provide the development server and Fast Refresh under their upstream MIT licenses, distributed with the npm dependencies. They are not bundled into offline HTML or required by the library at runtime.

Diagram relations are routed with [libavoid-js](https://github.com/Aksem/libavoid-js) 0.5.0, a WebAssembly build of [libavoid](https://www.adaptagrams.org/documentation/libavoid.html) (Michael Wybrow, Monash University), under the GNU Lesser General Public License 2.1 or later. Its license text is in packages/diagrams/licenses/libavoid-js-LICENSE, and the source of the version used is at [v0.5.0](https://github.com/Aksem/libavoid-js/tree/v0.5.0). Coord uses it unmodified through its public API. It loads as a module and a WebAssembly file of its own, which can be replaced with another build of the same version. The offline HTML does not include it.

fflate 0.8.3 supplies the compressed export archive and offline decompression. Its MIT license is in packages/diagrams/licenses/fflate-LICENSE and retained in bundled code notices.

PostgreSQL capture uses node-postgres (`pg`) under its MIT license, retained in its npm distribution. Local D1 fixtures use Wrangler (MIT/Apache 2.0) and workerd (Apache 2.0); these development tools are not bundled in exported HTML.

The Coord host (`packages/coord/src/host`), which the desktop app runs and `coord serve` starts, serves planning folders with [Hono](https://github.com/honojs/hono) 4.13.23 and @hono/node-server 2.1.11, and its WebSocket connections with [ws](https://github.com/websockets/ws) 8.23.0, each under its MIT license. Pairing links are drawn as QR codes with [node-qrcode](https://github.com/soldair/node-qrcode) 1.5.4 and its dijkstrajs 1.0.3 and pngjs 5.0.0 dependencies, under their MIT licenses. The desktop app bundles them into its main and host processes; their license texts remain in their npm distributions.

Dependencies are pinned in package-lock.json and retain their upstream licenses in their npm distributions. Coord itself is under the MIT license ([LICENSE](LICENSE)).

Coord's logos in `assets/` and its icons (the app's `app/build/app.ico`, `app.icns` and `app-1024.png`, the viewer's `packages/diagrams/assets/icon.svg` and the website's `site/public/favicon.svg`) are the Coord mark and wordmark from the envsemble brand assets, and `assets/envsemble-horizontal-on-dark.svg`, in the website's footer, is envsemble's own logo from them: original artwork, outlined into paths, so no font software is distributed. Application screenshots show the actual local viewer and planning integration. No upstream documentation imagery or third-party logo was copied into them. Interface components, icons and the font retain the notices above; Coord branding does not imply affiliation.

TypeScript 6.0.3 is distributed as the `typescript-compiler` npm alias under Apache-2.0, including its upstream license. Coord uses its classic compiler API for source inspection. TypeScript 7.0.2 remains a development type checker. The Java inspector is Coord source using standard JDK 21 compiler APIs; the JDK is an external prerequisite. prettier-plugin-java 2.11.0 is a development formatter under its upstream Apache-2.0 license.
