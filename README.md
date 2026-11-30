<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/coord-horizontal-on-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/coord-horizontal-on-light.svg">
  <img alt="Coord" src="assets/coord-horizontal-on-light.svg" width="180">
</picture>

[![CI](https://github.com/envsemble/coord/actions/workflows/ci.yml/badge.svg)](https://github.com/envsemble/coord/actions/workflows/ci.yml)
[![Version 0.10.0](https://img.shields.io/badge/version-0.10.0-blue)](CHANGELOG.md)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Hand off the work, not the decisions.** Coord is a desktop app for planning with Claude Code or Codex. You agree on the plan with your agent, it builds it, and Coord tells you when it's your turn, across every project. Plans, decisions and diagrams stay on your computer as Markdown in Git, so the next session starts from what you agreed.

![The Coord hub, dark: the open plans of the projects Coord and envUI, Your turn first, each saying what to do next, with its project, its steps done and how long it has waited](assets/hub.png)

## What you can ask for

Coord works through your agent, so it does whatever you think to ask. A few to start with:

- **"Full send: build the settings dialog. I'll check back later."** The agent plans it, builds it, has it reviewed and opens the pull request. The hub tells you when it's your turn.
- **"Grill me until we agree on the release channels."** One question at a time, until the plan goes from Draft to Accepted.
- **"Capture our order service and propose payment methods on it."** A class diagram of your code and database, with the proposal marked on it.
- **"Have Fable and Opus review it in turns."** Every agent and subagent on one timeline, with the time and tokens each spent.
- **"Research interesting hero sections and make a page out of them."** Agents build pages in a plan: research boards, options to choose from, data worth seeing.

<p>
  <img alt="A plan, dark: its summary, the decisions it settled, and its steps from understanding the request to done" src="assets/plan.png" width="49%">
  <img alt="A plan's statistics, dark: agent time, tokens, and a timeline with a lane for the session and each subagent, Fable and Opus reviewers taking turns" src="assets/statistics.png" width="49%">
  <img alt="An agent's proposal on a class diagram, dark: new and changed classes marked, the list of changes beside it" src="assets/comparison-dark.png" width="49%">
  <img alt="A page an agent made for envUI's landing page, dark: reference sites grouped by their idea, each with its screenshot and score" src="assets/research.png" width="49%">
</p>

## Get started

1. **Install the app**: the Windows installer or the Linux AppImage from [coord.envsemble.com](https://coord.envsemble.com) or the [releases](https://github.com/envsemble/coord/releases). Stable or Nightly; it updates itself.
2. **Connect your agents.** On its first start, Coord installs its plugin into Claude Code, Codex or both. **Settings › Agents** does it later.
3. **Start.** Open an agent session in one of your repositories and describe what you want to build, or ask "What is Coord and how do I use it?"

No account, no service and no API key: nothing leaves your computer unless you pair another device of yours.

## Learn more

- [App guide](app/README.md), [agent interface](docs/agent-interface.md), [diagrams](docs/diagrams.md), [progress and statistics](docs/progress-and-statistics.md), [pages](docs/pages.md), [remote access](docs/remote-access.md), [the coord command](docs/command.md) and [all documentation](docs/README.md).
- [Contributing](CONTRIBUTING.md), the [changelog](CHANGELOG.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

Coord is open source under the [MIT license](LICENSE). It covers the code, not the Coord and envsemble names, logos or icons, which remain envsemble's.
