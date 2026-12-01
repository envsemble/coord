<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/coord-horizontal-on-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/coord-horizontal-on-light.svg">
  <img alt="Coord" src="assets/coord-horizontal-on-light.svg" width="180">
</picture>

[![CI](https://github.com/envsemble/coord/actions/workflows/ci.yml/badge.svg)](https://github.com/envsemble/coord/actions/workflows/ci.yml)
[![Version 0.10.0](https://img.shields.io/badge/version-0.10.0-blue)](CHANGELOG.md)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Coord is a desktop app and a plugin for Claude Code and Codex that keeps your agents' plans. The plan, its steps, the decisions behind it and its diagrams are Markdown in a Git repository on your computer, so every session, agent and model starts from what was agreed. The app shows all of it, across every project, sorted by whose turn it is.

![The Coord hub, dark, showing every plan: a work item of three parts at Your turn, saying what to do next, its parts nested under it, then Coord's own finished work, each with its project, its steps or how it ended, and its agents](assets/hub.png)

## How it works

- **The planning folder.** Each project has one in `~/.coord/planning`: a work item is a folder with `plan.md`, a ledger of its steps and state, and whatever else the work needs (diagrams, slates, references).
- **The plugin.** Skills teach your agent to plan before it codes and to keep the plan true while it builds: `coord`, `coord-grill` (agree on the plan) and `coord-implement` (build the accepted plan). Delivery skills take a change to the end: `full-send` until it is merged, `full-stop` until its pull request is ready for you, with `council`, `opus-loop` and `babysit-pr` for review and CI. Tools change the planning state; hooks check every planning edit and measure each session's time, tokens, models and subagents.
- **The app.** The hub, each plan with its steps and sessions, diagrams, statistics, a roadmap of each project's work and the slates agents make, read from the same folder and updated as agents write to it.

No account, no service and no API key. Nothing leaves your computer unless you pair another device of yours.

## Ways to use it

- **Run several projects at once.** Accept a plan and hand it off with "coord implement" (add "full send" to have it merged too), then work from the hub's Your turn list, which says what each plan needs from you.
- **Get second opinions.** "Council" has three reviewers (Claude Opus, or the models you name) look at a change or a decision side by side; "opus loop" reviews a change in rounds before its pull request.
- **Hill-climb a design.** Have models judge rounds against apps you admire, with each round's screenshots on a page you look through.
- **Compare models on your own work.** Each plan's statistics show agent time and tokens by model and effort, and a timeline of every subagent.
- **Map a codebase before changing it.** Capture TypeScript, Java or a database as a class diagram, and see a proposal marked on it.
- **Find past work.** Search `tag:0.8.0`, or ask your agent what was done for a release and why.
- **Work from your laptop** on your workstation's projects, paired over Tailscale.

<p>
  <img alt="A work item's statistics at the end of its page, dark: a timeline with idle time folded, a lane for each of its nine parts and for each session, beside its agent time, tokens and models" src="assets/statistics.png" width="49%">
  <img alt="A page an agent made for envUI's landing page, dark: reference sites grouped by their idea, each with its screenshot and score" src="assets/research.png" width="49%">
</p>

## Install

Download the Windows installer or the Linux AppImage from [coord.envsemble.com](https://coord.envsemble.com) or the [releases](https://github.com/envsemble/coord/releases). On its first start, Coord installs its plugin into Claude Code, Codex or both, and puts the `coord` command on your PATH. Then open an agent session in a repository and ask "What is Coord and how do I use it?"

To work on Coord itself, see [CONTRIBUTING](CONTRIBUTING.md#set-up-and-run).

## Learn more

- [App guide](app/README.md), [agent interface](docs/agent-interface.md), [diagrams](docs/diagrams.md), [slates](docs/slates.md), [progress and statistics](docs/progress-and-statistics.md), [remote access](docs/remote-access.md), [the coord command](docs/command.md) and [all documentation](docs/README.md).
- The [changelog](CHANGELOG.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

Coord is open source under the [MIT license](LICENSE). It covers the code, not the Coord and envsemble names, logos or icons, which remain envsemble's.
