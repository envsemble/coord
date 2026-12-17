# Coord desktop app

![The Coord hub, dark, on the computer Workstation, showing All: each plan with its project's avatar, starting with Your turn (the sample project Northwind's work item of three parts, saying what to do next, its parts nested under it), then Closed (Coord's own work, a work item of nine parts); each row with its project, its steps or how it ended, and its agents; the title bar holds the Coord mark, Plans, Settings, the computer menu, and the search, and the heading line the project menu, Statistics, Roadmap and the Open, Closed and All filter](../assets/hub.png)

Coord is a desktop app for your Coord projects and their plans. Every window opens on the hub, one list of every plan of the computer's projects, and shows one place at a time: the hub, a plan, its statistics, a diagram, a file, statistics, a project's roadmap or Settings. Discuss changes with your agent in chat; the agent edits the records, and Coord shows them as they change.

## Install

Coord is built for Windows and Linux. Builds are unsigned for now; a newer version installs over an older one, and the installed app updates itself (see [Updates](#updates)). Each [GitHub Release](../docs/releases.md#github-releases) carries both; `npm run package` in a checkout builds the one for its system into `app/release/`.

- **Windows:** run `Coord-Setup-<version>.exe`. SmartScreen warns about an unsigned app the first time: choose **More info › Run anyway**. It installs for the current user only, without administrator rights (you can pick the folder), and adds Coord to the Start menu. Uninstall it from **Settings › Apps**; your Coord home is kept.
- **Linux:** make `Coord-<version>-x86_64.AppImage` executable (`chmod +x`) and run it.

The app carries the [`coord` command](../docs/command.md) and the Coord plugin for agents. Each start of a new version copies them to `agent/` in the Coord home, and the first start puts the command on your PATH without asking, as VS Code does with `code`: the user `Path` on Windows, a link at `~/.local/bin/coord` on Linux (an existing file there is left alone). The command runs on a Node.js the app ships with it, copied there too, so nothing else needs installing. The copy of the plugin calls the command by its full path, so an agent started before the PATH changed runs it too. Then the onboarding connects your agents (see [Settings](#settings)); after an update, Coord refreshes the plugin in the agents it connected. Uninstalling on Windows (not updating) disconnects Claude Code and Codex where Coord connected them, since their plugin calls the command, and takes the command off the PATH.

### Updates

The installed app updates itself from the [GitHub Releases](../docs/releases.md#github-releases) of envsemble/coord, on one of two channels: **stable**, the releases, or **nightly**, a build of `dev` every six hours. A build follows its own channel until **Update channel**, in **Settings › About & updates**, chooses the other. Coord checks the channel when it starts and every four hours. A newer build shows as **Update** in the title bar and in Settings › About & updates: a click downloads it, and **Restart to update** installs it and starts it again (on Windows the installer runs without its pages, into the same folder; on Linux the AppImage replaces itself). Nothing downloads or installs on its own.

Coord never moves to an older build, whose code may not read the home this one wrote: a nightly switched to stable stays until a stable release newer than it is out. Updates are off in a development build (`npm run dev`), in the end-to-end build, on Linux when Coord does not run as its AppImage, and with `COORD_NO_UPDATES=1`; Settings › About & updates then says why. The builds are not code-signed, so an update's integrity rests on HTTPS and the SHA-512 in the channel's update file (`latest.yml` or `nightly.yml`).

### Linux sandbox

Coord keeps Chromium's sandbox on and never disables it. An AppImage cannot use Chromium's setuid sandbox helper, so it needs unprivileged user namespaces. Ubuntu 23.10 and later restrict those through AppArmor; there the AppImage launcher would start Coord with `--no-sandbox`, and Coord refuses to run that way: it shows "Coord does not run without its sandbox" and quits (the log records it too). Allow the namespaces instead, either:

- allow them until the next reboot: `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0` (add `kernel.apparmor_restrict_unprivileged_userns=0` to a file in `/etc/sysctl.d/` to keep it), or
- give the AppImage its own AppArmor profile, `/etc/apparmor.d/coord-desktop`, then run `sudo apparmor_parser -r /etc/apparmor.d/coord-desktop`:

      abi <abi/4.0>,
      include <tunables/global>
      profile coord-desktop /home/*/Applications/Coord-*.AppImage flags=(unconfined) {
        userns,
        include if exists <local/coord-desktop>
      }

  Adjust the path to where you keep the AppImage.

Coord also refuses `--no-sandbox` and `ELECTRON_DISABLE_SANDBOX` given any other way, and its desktop entry never adds them.

## The window

A window has one row at the top, its title bar, from the left:

- the Coord mark, then the **back** and **forward** arrows;
- **Plans**, a button that opens the hub with every plan (the hub leads on to each project's plans and the statistics, with each project's roadmap);
- **Settings**, a button that opens [Settings](#settings) (Ctrl+,);
- the **computer menu**, the name of the computer the window works on: this computer and the paired ones (choosing one shows its plans in this window), and **Remote access…**, which opens **Settings › Remote access** (see [Remote computers](#remote-computers));
- **Update**, beside the computer, while a newer Coord is on offer, downloading or ready (see [Updates](#updates));
- at the right: **Search** (Ctrl+K, or Ctrl+P), on every page, record-health notes when the shown project has any, and the system's window buttons.

The window's other commands (New Window, zoom, full screen) keep their shortcuts, Ctrl+Shift+N, Ctrl++, Ctrl+-, Ctrl+0 and F11. Empty space in the title bar moves the window, and a double click maximizes it.

**The breadcrumbs** of each page lead back the way you came: **Plans** (every plan), the project (its plans), then the plan, as in Plans › Northwind › #0001-1; a part of a work item of several names the work item, then the part (Plans › Northwind › #0005 › Part 2).

**Back and forward** step through what the window showed: the hub with its project filter, plans at their headings, their statistics, diagrams and files, statistics and roadmaps. Use the arrows, Alt+← and Alt+→, or the mouse's back and forward buttons. A place shown again is where it was left. With a menu or dialog open, the mouse's buttons only close it, and fields keep Alt+← and Alt+→.

**New Window** opens another window on the same computer; Ctrl+Shift+W closes one. Windows open at quit come back at the next start, each with its size, position and place; so does the last window closed. A window whose paired computer does not answer at the start shows the hub at once and its place when the computer answers.

**The search** (Ctrl+K or Ctrl+P, or **Search** in the middle of the title bar) searches every active project of the computer: plans, ledger steps, documents with their headings and text, diagrams and their elements, glossary terms and projects. A plan's tags match as words, and `tag:0.8.0` keeps only the plans tagged `0.8.0` (with words, those that also match them); plans show their tags. Results come grouped by kind, each with its project and plan, and open where they are: a plan, a document at its heading, a diagram at its element, a project's plans in the hub.

| Shortcut                 | Action                                               |
| ------------------------ | ---------------------------------------------------- |
| Alt+← / Alt+→            | Back / forward                                       |
| Ctrl+K, Ctrl+P           | Search                                               |
| Ctrl+Shift+E             | Open the plan's Files and bring the keyboard to them |
| Ctrl+,                   | Settings                                             |
| Ctrl+Shift+N             | New window                                           |
| Ctrl+Shift+W             | Close the window                                     |
| Ctrl++ / Ctrl+- / Ctrl+0 | Zoom in / out / actual size                          |
| Ctrl+wheel               | Zoom in / out                                        |
| F11                      | Full screen                                          |

## The hub

The hub lists every plan of the computer's active projects, grouped by whose turn its agents say it is, in this order: **Your turn** (what you are to do: merge a PR, try something, answer questions), **Working** (agents planning or implementing it), **Waiting** (on a PR's checks or reviews or something else, or blocked), **Later** (ready to start, drafts nobody is on, and work under way that says nothing, marked **No state**) and, when asked for, **Closed**. Every group lists the latest change first; only groups with plans show. Coord never guesses a status from what sessions do: agents declare it, and the session start points them at what no longer adds up.

Its heading line holds the title (**Plans**, or the project's name when filtered), **Statistics** (all plans', or the project's beside its roadmap; see [Statistics](#statistics)), **Search every project**, the title bar's search in the same style, which opens the search and never filters the list, the project menu (**All projects**, or one active project; see [Projects](#projects)) and the state filter (**Open**, **Closed** or **All**, each with its count). The project chosen is part of the place, so back and forward and a plan's breadcrumb set it.

Every plan is a row; a click anywhere on it but on a link opens the plan. A row shows:

- **Plan:** its status icon, title and number (**#0032-1**: its work item's number, then its part's), its slates as their icon and how many (their names when pointed at), and **New** when it is new to you (see [What is new to you](#what-is-new-to-you)). A work item made of several parts has a chevron before its icon, is a row for the whole (**#0032**) that folds at a click, with its parts under it (see [Work in parts](#work-in-parts-and-in-several-projects)). Work under way (Your turn, Working, Planning, Waiting, Blocked) has a taller row with what its state is for (what you are to do, in amber, followed by the slate it is on as a link that opens it; what it waits on), else the step being worked on (**Now:**) or next (**Next:**) in its phase's colour, or, for blocked work, why it is blocked. A PR, issue or commit that line names (`owner/repo#12`, `owner/repo@4ab195a`, a GitHub URL) links to its page in the browser, a PR with its live state after it as a small mark, as on the plan's page (open, draft, merged or closed, and its checks), named when pointed at; the hub asks about them again when its window comes forward, at most once a minute. Nothing else follows from a PR's state: the row stays where it is.
- **Project:** the projects the plan is in: one by its name, several as their avatars. The column shows when the plans listed are in more than one project.
- **Steps:** a bar with the steps done, the planning steps in their own colour, and "N of M"; a draft shows its planning steps. Closed work shows how it ended (**Complete**, **Partially done**, **Superseded** or **Abandoned**), when, and where it was continued.
- **Agents:** the main model and its reasoning effort (and how many others), agent time as reported, tokens and, on taller rows, subagents.
- **Changed:** when it last changed. In **Your turn** and **Waiting** the column is **Waiting**: how long the state has stood (**5 hours**, **3 days**), or a dash when the plan does not say since when.

**Pointing at a row says more**, in the app's own hints, at two paces. What is pointed at on purpose answers almost at once: the status icon (its name), a part's number, a group's chevron (**Hide its 2 parts**) and its number (**Open its plan**), the steps (done of all, planning and implementation apart, and the step worked on or next), the model (its identifier and provider), the agents' time (by stage), a date (the moment), several projects' avatars (their names), a PR and its mark, and a folded group's parts (each with its state). Text the pointer merely crosses answers once the pointer has rested on it for half a second: a plan's title opens a card with its summary above the row (and its whole title, where the row cuts it short), from the title's own letters and not from the rest of the row, and a line cut short (what the state is for, why it is blocked, a project's name) says itself whole under the row; a line that fits says nothing more. A press opens no card: it opens the plan. Keyboard focus resting on a row opens its card too. A click on any of these still opens the plan, or folds the group.

**The list moves only to say what changed**, briefly (envUI's 160 ms for a panel that opens) and never before a click is taken. A group's parts fold away and come back as a panel does: the table's frame closes over them and the rows after rise with it, the chevron turning. When plans change while the hub shows (an agent reports, a state changes, a PR merges), the rows that stay slide to their new places, a table grows or shrinks with its rows, a row that arrives is uncovered where it lands, one that leaves fades where it stood as the rows after it close over it, and a group that appears opens from nothing; a row that would travel further than the window is tall is simply there, and a change wholly above the window leaves the rows in sight where they are. Other plans (another project, a filter) are shown at once, as a click's answer should be. A part's tile changes colour under the pointer as the rows do. Where the system asks for reduced motion nothing moves: changes take effect at once, and a group's parts fade in.

## A plan

![A work item of three parts in Coord, dark: Saved payment methods, #0001 of the sample project Northwind, 3 parts, at Your turn on its slate Choosing a saved card. Below it the first part's plan; at the right Progress (6 of 17 steps done) with each part's ledger, the third blocked, and beside it the work item's slate and its five diagrams as cards](../assets/plan.png)

A plan's page shows:

- **The breadcrumb**: Plans, the project (leading to its plans in the hub), then the plan's number, or for a part the work item's number (which opens its first part) and the part (#0046 › Part 2).
- **The title and one status line**, with the plan's tags under it: its status (Your turn, Working, Planning, Waiting, Blocked, Draft, Ready, No state, Complete, Partially done, Superseded or Abandoned) with what its state is for (what you are to do, in amber, its references linked: a PR shows its live state), the slate it asks you to open when the ask is on one (a click opens it), and since when, or else one fact, such as the steps done, the planning step of a draft, or when closed work ended; "archived" when it is.
- **The summary**, a few sentences on what the work is and where it stands.
- **The plan** itself. A section headed **Request** (or **Request (…)**), where the plan keeps the user's words, shows folded; its heading opens it. A link to a diagram shows as the diagram's, with a purple diagram icon (see [Diagrams](#diagrams)); tables keep columns wide enough to read, and scroll sideways when they have more than fit. What the plan references opens from it: other plans and documents in the window, PRs with their state (open, draft, merged or closed, and failing or running checks), commits and files.
- **What there is to open**, in a column of its own at the right where the window has room (over the plan where it has less): **Slates** and **Diagrams**, two to a row in the column, drawn as an app launcher draws them: a large icon on its kind's tint and the name centred under it, a slate by its title, a diagram by the start of the title its layers share, its later layers after it without that start, each with its layer under its name: **Captured**, a date, **Proposal**; a click opens it; the slate the work item asks you about breathes with a soft amber halo while the ask stands, still where the system asks for reduced motion; one you have not opened says **New**, a diagram changed since you opened it **Updated**.
- **The side column**, which stays in view as the page scrolls (one taller than the window scrolls with the page until its end shows): **Progress** (a bar with the steps done and left, then the steps themselves, planning steps in their own colour before the work's own steps (work with no planning stage has only its own, and a plan with no text says so), the one in progress pulsing while agents work), any blocker, **handoffs** (the work it continues above the steps, the work that continues it below them) and **Sessions** (the agent sessions that worked on it by their titles, the latest first, marked while one works).
- **Files**, at the left of a plan and its pages when you open them (the panel button at the right end of the title bar, or Ctrl+Shift+E; closed, the page has the window's width, and the window remembers which), with the plan's own work folder as a tree, the file shown marked. It stays in view as the page scrolls and scrolls on its own. A click opens a file in the window, a diagram file as its diagram; its context menu offers **Open** (**Open Diagram**), **Open as Text**, **Show in Folder** and **Collapse All Folders**. Arrow keys, Home and End, type-ahead and Enter work in the tree; Ctrl+Shift+E brings the keyboard to it. Drag its right edge (or use the arrow keys on it) to make it wider or narrower; a double click returns it to its width, and the width is kept. A narrow window leaves it out.
- **Parts**: a work item of several parts is one page, whichever part you open: titled as the whole (with its number and how many parts it has), its status line speaking for the part that needs you most (named: **Part 6**), with every part's steps, projects and tags. Its plan is its parts' plans as sections, in order, each a heading with the part's status, **Part 2 · Refund to the original payment method** and its steps, which folds its summary and plan; the parts with steps left start unfolded, and the part you opened, which comes into view. Its side column has one **Progress** (a bar for the whole cut into its parts, then each part's ledger, one under another, each folding), and one **Sessions** for all the parts, its slates and diagrams are every part's, and its statistics are all the parts'. The breadcrumb names the work item, then the part you opened: Plans › Coord › #0046 › Part 2.
- **A narrow window** puts the plan in one column: the tags, the slates and diagrams, the plan, then the side column.

### Work in parts, and in several projects

A work item has a number and is made of **parts**, each with its own plan, steps and statistics, numbered in the order they were made: **#0032-1**, **#0032-2**. Most work has one part. Some work is better thought of as several pieces, each planned and done on its own: the first part then says what they add up to, and the others follow under the same number. Agents set them up with the plugin's tools ([agent interface](../docs/agent-interface.md)). This is not a handoff: continuing work says where work went next, parts say what one piece of work is made of.

A part's number never changes. Work that existed before it became a part of another work item keeps its old number as a former ID: `work-0047` in an old plan, PR or commit still leads to it. In files and tools the first part is written with the number alone (`work-0032`), as it always was, so everything written before still means what it meant.

A work item can be in several projects, and each of its parts in projects of its own: its plan lists them (`projects`), and without them it is in the project that keeps it. A release of a library and the applications that take it up is one work item of the library's project, with a part in each application's project.

On the hub a work item of several parts is one entry: a row for the whole, with its first part's title and its number (**#0032**), whose turn it is as its most pressing part says, and its parts' steps, agents, time and projects added up; work of one part is a row like any other. Its row comes where its most pressing part is (Your turn before Working, before Waiting, before Later) and is open while any of them is. Under it, its parts are rows of the same table, in their numbers' order, the first included, so their steps, agents and times stand in the table's columns: numbered, with no line between them, each a row like any other, with its state, what it is for, its steps and its agents, and its projects where they are not the group's. Each is a tile of its own, a rounded surface a step quieter than the rows', set in from the table's edges, with a little room between one and the next, so a group's parts read as a list of their own, closed off from the next group's row however many groups follow each other. The group's own row is the colour of every other row of the hub, folded or not, as is the room around its tiles; its title is a weight heavier. A click anywhere on the group's row folds its parts away or shows them again (the chevron before its icon says which way it is; the row is the button, and under the pointer the whole group lights up as a row does, around its tiles too); its number opens its first part, and a click on a part opens the part. Folded, the group says how many parts it has and how many are your turn. A group shows its parts until it is folded and stays as it was left, on this computer. In a hub with such work every row leaves the chevron's room before its icon, so the titles start on one edge. The hub filtered to a project lists the entries with a plan in that project, a group whole. The counts count entries.

**Links to work.** Agents name work in a chat as a link, such as **coord#0046-2 Hub rows say more**: a click opens that plan in Coord. The link is a page of Coord's site (`coord.envsemble.com/open#coord/0046-2`), which hands the address to the installed app; if Coord is closed, it starts on that plan. The first time, the browser asks whether it may open Coord. The link works on the computer that has the project; elsewhere Coord says it has no project of that name. Coord registers itself for these links each time it starts; uninstalling it leaves that registration, and a click then ends in the system's own message.

**A plan's statistics** end its page, below the plan, the side column and the slates and diagrams, whichever ends last: its **Timeline** (a lane per session and subagent with its working stretches and its waits for you, a session's subagents, when more than two, under a row that folds them into one and opens them; at first with its idle time folded, each stretch of work as wide as its time and each idle gap of more than three hours a narrow hatched break, the work after a long one marked with how long it was (**Nov 30 · 9 days later**); **As it passed** shows time as it passed, to zoom with Shift and the wheel or the arrow keys and drag along) and beside it, in a side rail, its figures (agent time, the time at least one agent worked, tokens and sessions) and its agent time and tokens **By model and effort**. A work item of several parts has one timeline of every part's agents, with a lane per part at its top showing when the part was worked on: point at a part (or at any stretch) to light its time, the other parts' stretches dimmed; click it to choose it, and the figures, models and sessions are that part's; click it again, or **All parts**, for all of them.

## Projects

A **project** is a planning folder in the [Coord home](../docs/command.md#the-coord-home), named by the `name` in its `planning.json`, with the **folders** it covers on its computer, such as your repositories. An agent working in one of them, or in a folder inside one, plans in that project.

Projects are made and managed in the hub's **project menu**, beside the search. It lists **All projects** and every active project, each with its avatar (its initials in a colour of its own), what agents do on it (how many need you or are working), its open plans and when it changed; choosing one shows its plans. For the project chosen it offers:

- **Folders…** shows its planning folder and the folders it covers, and adds (chosen in the file manager) or removes them;
- **Show in Folder** and **Copy Path**, for its planning folder;
- **Rename…** writes the new name into its `planning.json`, where agents read it too;
- **Archive** takes it and its plans out of the hub and the search.

**Archived projects** lists the archived ones; choosing one restores it. Coord never deletes a project; to drop one, remove its folder from the home.

**New Project…** (in the hub's project menu) asks for a name and the project's folders, each chosen in the file manager (the first one names the project until you type a name); a project may have none yet. Coord creates the planning folder in the home from the bundled templates, as a Git repository with a first commit. Agents can create projects too.

## Statistics

Statistics open from the hub (all plans', or the project's when the hub shows one project) and from **Plans › Statistics**. [Progress and statistics](../docs/progress-and-statistics.md) explains what agents report and how Coord counts it.

When the window is wide enough, statistics stand beside a [roadmap](#roadmap) and follow it: a project's beside its roadmap, and all plans' beside one roadmap of every active project's work together, each node with its project's avatar at its corner. The statistics on the left, centred in the room the roadmap leaves, are of the time the roadmap shows, and change as it moves and zooms.

- **The time in view** heads them, its dates and days.
- **Its figures:** the tokens used, large, then the agent time and the plans completed.
- **Work:** the work items that used the most tokens in that time, with their tokens (of every project's work, each with its project's avatar); a click opens one. Pointing at a node on the roadmap marks its row, there even when its work is not among the most, and pointing at a row marks its node, the roadmap moving to show it; the rest dims.
- **Models:** the models that used them, with their tokens and their colours in the chart.
- **All time:** the project's (or every project's) tokens, agent time and plans completed, unless the time in view is all of it.
- **Tokens over time** run down between the statistics and the roadmap, on the roadmap's own time: each day's tokens reach left from the line beside the roadmap, the busiest day to the chart's edge, in bands by model in their colours (the most used against the line; the Models list carries the same colours). Point at it for a day's tokens, the models that used them (with each one's tokens where more than one worked), and agent time. The wheel, a drag or a pinch over it zoom and move the roadmap.

In a narrow window, statistics are a page of their own over a period: the **Last 4 weeks** (by day), the **Last 3 months** or **All time** (by week).

- **The figures** of the period, each with its change against the period before: agent time (every agent's added up), plans completed, the median time to complete (from acceptance to completion) and the time work waited on you.
- **Work over time:** agent time per day or week, stacked by model and effort (each in a colour of its own, the same wherever Coord shows it), with the time at least one agent worked as a line and the plans completed marked; a bar says on hover what it holds, and the same figures are in a table, folded.
- **Models and effort:** agent time and tokens by model and reasoning effort, with each one's share.

## Roadmap

A project's **roadmap** is all its work in the order it happened, as one picture. It stands beside the project's [statistics](#statistics), under the breadcrumb Plans › the project › Statistics, and comes back after a restart like any other place.

- **Time runs down the page**, the oldest work at the top, then **Today**, then the work not started yet. Each work item is a node: its status icon and title (up to two lines, the rest in its hint), then its number, status and steps. It stands at the week its work started: its first agent report, or, before any, when it was made ([Progress and statistics](../docs/progress-and-statistics.md#the-roadmap)). Time is told quietly at the side: each month's name and each week's date beside where it starts, and one line across the work for today. A week holds the work that started in it whole, so a busy week takes more room than a quiet one, and in a week the work stands in the order it started.
- **Not started**, below Today, holds the work nobody has started yet (no report, no state, no step done), in the order it is to be done: it has no date to stand at.
- **Lines** join a work item's parts in their order (the heavier line) and each handoff to the work that continues it. A handoff's line is dashed. They run between the lanes and never under a node they do not join. Point at a node (or move to it with the arrow keys) and its lines stand out while the others step back, so a long one can be followed to its end. Work joined to the work before it goes on down that work's lane, so a chain of handoffs or a work item's parts read down one line; other work takes the first free lane at its time, and work with no line still shows, at its time. The lanes stand side by side, as many as the window holds; past them the roadmap grows down rather than wider.
- **Another project's work** at the other end of a handoff is a dashed node with that project's avatar and name; a click opens it in its project.
- **Closed work** is quieter, its title and edge muted. Nothing on the roadmap pulses: the hub and the plan say what waits on you.
- **Work new since you last left the roadmap** is marked **New**, until you leave it again, so it reads as what happened while you were away.

It always shows all the project's work, so its history shows. It stands on a canvas as wide as its lanes, beside the statistics, and opens at its newest end with Today in view. It moves as a diagram does, up and down only: the wheel zooms about the pointer (with Ctrl, it zooms the window, as everywhere), as do a pinch on a touch screen, the zoom controls at the canvas' corner and the keys + and −; a drag moves along it, and a flick keeps it moving, slowing to a stop; **Fit** (or 0) shows the whole roadmap, and the zoom's percentage goes back to 100%. It zooms from the whole roadmap to 100%, and stays against the tokens' line, so it never needs moving sideways; zoomed out, it narrows, and the tokens' chart keeps its width and stays against it. Below 60% a node is a block, toned by its state. The month in view stays named at the top. A click on a node opens its work item; a drag that starts on a node moves the canvas and opens nothing. The nodes are a list in time order for the keyboard and screen readers, each naming what it is joined to (**continues #0010**, **after part #0005-1**); the list is one stop for Tab, and the arrow keys move up and down a lane (↑ ↓) and to the nearest work in the lane to the left or right (← →), Home and End to the first and last; the canvas moves to show the work moved to.

The Coord plugin's hooks record what agent sessions do on a work item: the model and its effort, agent time (subagents included), tokens, and whether the work was being planned or implemented. The reports go into the home database under the project, so they follow the work item when it is archived.

## What is new to you

Coord remembers what you have opened, on this computer, in its home database (never in a planning folder; for another computer's projects, it is what you opened here), and marks what is new with a small **New** or **Updated** tag that holds still. Only an ask waiting on you breathes.

- **On the hub**, a plan you have not opened since it appeared is **New**, and one that turned your turn after you last opened it **Updated**. A plan stops being marked when you open it: the hub showing it is not enough. A work item whose parts are all new is marked once, on its row; a folded one says how many of its parts are new. While plans shown are marked, the filter menu ends with **Mark 4 as seen** (saying how many), which takes them as seen; the note it leaves offers **Undo** for a few seconds. Work that closes and opens again is not new: you had opened it.
- **Among a plan's slates and diagrams**, one you have not opened yet is **New**, and a diagram that changed since you last opened it **Updated**.
- **In the plan itself**, what changed since you last read it: a thin bar in the margin beside the heading of each section that changed or was added, and beside each step in Progress finished since then, with a line over the plan saying how many (each a link to the first of them) and since when, and **Mark as read** at its end. A section's bar says, when pointed at, whether the section changed or is new. The marks stay while you read. A section counts as read once its heading has been on screen, a step once it has; one you did not scroll to is still marked next time. **Mark as read** takes the whole plan as read, and the marks go.
- **On a work item's page**, a part you have never opened, on its heading until you unfold it, and **on the roadmap**, work new since your last visit.

Statistics, Settings and the project menu are not marked. The first time a version of Coord that marks things runs, all that is there counts as seen: nothing is marked until something changes.

## Diagrams

Diagrams belong to their plan: PlantUML (`.puml`) files in its work folder, usually under `diagrams/`, which the agent writes like any file and Coord only reads. [Diagrams](../docs/diagrams.md) describes the subset Coord reads.

A plan links a diagram with an ordinary Markdown link in its text (`[Order model](diagrams/orders.puml)`); a fragment (`diagrams/orders.puml#Order`) names an element. The link shows inline as the diagram's, in purple with a diagram icon; its tooltip gives the diagram's title and provenance (**Generated from code**, **Generated from database**, **Agent proposal** or **Agent-authored**), and it opens the diagram, at the element it names. Diagrams also open from links, from Files and from the search.

A diagram fills the window below the title bar, with one row of controls over the canvas, as a page's header: the breadcrumb, then, at its end, the layers' views, a proposal's changes in brief and **View** (**Show changes**, **Fade what stays the same**); the zoom (its level, a menu to zoom in, out, to 100% and to fit) stands in the bottom corner. Another diagram opens from the Files tree, the plan's links or Search. A capture, the proposals over it and the later captures compared with it are one diagram with layers, each laid out for what it holds, the elements they share gliding to their places on a switch: the Files tree lists its layers under its first file, the one shown marked, and `[` and `]` step between them. A captured model's history across the project (every capture of the same code or database, in any work item, each followed by the proposals over it, those never built marked so) is a slider along the canvas's bottom in their place: scrubbing it, or `[` and `]`, shows each version in turn, one from another work item in place with its breadcrumb leading there. The plan's breadcrumb stays above the diagram. A proposal, or a capture compared with an earlier one, opens in its change view, its changes marked on the diagram in their colours and summed up on the band (**+11 ~4 −2**); pressed, the summary lists them in a popover, where choosing one frames it on the canvas and the arrows step through them. **Model guide** opens a class diagram's scenarios beside it. When a file changes, the view updates and keeps its camera and selection; a diagram with problems lists them by line and column instead.

## Slates

A plan's agent can make slates: views in its work folder's `slates/` (`pages/` in work from before slates, which still opens), such as a choice between layouts or a dashboard of measurements, written in React on envUI. A slate opens in place, like a diagram, from the plan's link (shown with the slate icon, in teal), from Files (its folder, whose chevron lists its files) or from the search, and fills the window beside Files under the plan's breadcrumb. It updates as the agent changes it. What you choose on a slate is saved beside it, and the agent hears of it with your next message. When a slate needs you, its agent makes the work item your turn with a note naming the slate: the hub shows the ask like any other, the plan's status line offers the slate after the note, and the slate has an amber dot in Files, on its link and on the folders above it while they are folded, until the agent's next state clears it. (A page from before slates that asked in its own `page.json` still shows it, while the work item's state names no slate.) A slate is called by the title it gives itself, else by its folder's name in words. A slate that fails shows why in its place. **Export**, at the right of its breadcrumb, saves the slate as one HTML file where you choose (a notice then offers **Show in Folder**), with its current choices and data, to send to someone outside Coord: it opens offline in any browser, as a copy to look at (what is chosen there is not saved). [Slates](../docs/slates.md) says how slates run.

## Settings

**Settings** in the title bar (Ctrl+,) opens Settings over the window, at **Appearance**; Esc closes it. Its pages are in the side panel, and the search at its top (or /) finds a setting on any page. The title bar's search finds settings too, and switches the theme, checks for updates, pairs a device and opens the logs at once.

- **Appearance**: the theme, **System**, **Light** or **Dark**, for every window, each drawn as Coord's window in it.
- **Agents**, this computer's: **Claude Code** and **Codex**, each with its status (**Connected** with the version of the Coord plugin it has, **Not connected**, or **Not found on this computer** with a link to install it) and **Connect** or **Disconnect**. Coord finds an agent as a program, on the PATH as your terminals have it (read again at start); for one it does not find, **Choose program…** picks its program (`claude`, `codex`; `.exe` or Codex's `.cmd` on Windows), which Coord uses until you **Clear** it. Connecting installs the Coord plugin into the agent with the agent's own commands, which can take a minute; the row shows it, and says why if it fails, with **Try again**. A connected agent's row then says whether it runs Coord: **Ready** with its last session, **Waiting for a first session**, or a warning: **Hooks not trusted** (type `/hooks` in Codex and trust them) or **Coord's hooks aren't running** (a session used Coord's tools, but no hook ran; in Codex, `/hooks` trusts them again). A session that ran the hooks makes it Ready, whatever Codex's configuration says. The hub shows this computer's warnings too, until they are resolved. **Set up manually…**, in each agent's More menu, lists the commands that install the plugin, to copy (Connect also grants the agent Coord's home). In a window on another computer, Agents is still this computer's: connecting installs the plugin here.
- **Remote access**, both ways of pairing: **Allow connections** and **Paired devices**, for the window's computer, and **Other computers**, the computers this one is paired with (see [Remote computers](#remote-computers)).
- **About & updates**: Coord's version, its update and the update channel (see [Updates](#updates)), then the Electron, Chromium and Node.js versions, the system and the Coord home, with **Open logs** and **Copy system info**.

Until it is finished, Coord starts with a short onboarding instead of the window: what Coord is, the agents on this computer (those found are ticked; untick the ones to leave alone, or all of them), connecting them, and how to start: a new session in one of your repositories, asking "What is Coord and how do I use it?", with the warnings above for an agent connected. **Finish** ends it; Settings › Agents connects agents any time.

## Remote computers

**Allow connections**, in **Settings › Remote access**, lets your other devices work on this computer: choose the network (Tailscale, a local network or this computer only) and the port. **Pair a device…**, on **Paired devices**, creates a five-minute, one-time pairing link (with its code and a QR code under **Other ways to pair**). A link may grant **Can pair and revoke devices**. Revoke devices there too. In a window on another computer, Paired devices manages that computer's pairings, when this device may pair and revoke devices there.

**Connect to another computer…**, on **Other computers** in **Settings › Remote access**, pairs with another computer from its link. Then choose it in the computer menu to work on its projects in this window, or open it in a new window from **Other computers**, which also forgets a paired computer. On another computer you can create projects (a name only: their folders are chosen in Coord on that computer), rename them, and archive and restore them (the archive state is this device's). Show in Folder works only on this computer's files. See [remote access](../docs/remote-access.md).

## Staying current

Coord watches the planning folders it shows instead of polling. Changes are collected for a moment and applied together, so an editor's save, a Git checkout or a commit each cause one refresh.

- A **`planning.json` that breaks** keeps the last good view, with the error above it, until the file is readable again.
- A **project whose folder is moved or deleted**, or that cannot be read, says so in place of its page, and shows again when it can.
- A folder that **cannot be watched** (Linux's inotify watch limit, say) is checked every 10 seconds instead, and Coord says so above the page.
- A **window that crashes** reloads, showing what it showed. If it crashes three times within a minute, Coord asks whether to reload it again or close it.

## Security and privacy

The app follows Electron's security checklist:

- The window runs with context isolation and Chromium's sandbox, without Node.js integration, `remote` or `<webview>`, under a strict content security policy: no inline or remote scripts, no `eval`, no network connections. A work item's slate runs in a frame on an origin of its own (`coord://page`), which may query the network and reaches Coord only through its window (see [Slates](../docs/slates.md)).
- It talks to the main process only through `window.coord`, a fixed list of messages whose every argument is checked (`shared/validate.ts`). Each window has its own session, whose `coord:` protocol serves the app and only the planning folders of that window's projects.
- Navigation away from the app and new windows are blocked; web links open in the system browser.
- The installed app registers itself with the system for links that name work (`coord://open/<project>/<part>`). It shows the plan such a link names, in a project this computer has, and does nothing for any other address. The site's page that forwards such a link reads it after the `#` of its own address, which browsers never send to a server.
- Commands a page could misuse wait for you. Right after your click, key press or tap in the window, which a page cannot fake, Coord runs one: exiting, opening a window or the logs, turning remote access on or moving it, pairing with another computer, opening a web address in the browser, a link in its application, or a file in your editor. Otherwise it first asks in a system dialog the page cannot answer. Creating a pairing link always asks first.
- Electron fuses turn off running as Node.js and `NODE_OPTIONS`; the `coord` command runs on its own Node.js, which the app ships and copies to the Coord home. The installer and AppImage also turn off `--inspect`, and refuse to start with `--remote-debugging-port`, `--remote-debugging-pipe` or `--inspect`, which would let other programs control the window.
- Planning folders are read by the Coord host in a separate process, which the main process reaches over loopback with a token made at each start; windows never reach it directly.
- No data leaves the computer unless you turn on remote access; then the devices you paired can work on its projects. The one request Coord makes on its own is the update check, which reads the release list and update file of envsemble/coord on GitHub and sends nothing of yours. There is no telemetry or crash upload.

## Diagnostics

**Open logs**, in **Settings › About & updates** (or the title bar's search), opens `logs/` in the Coord home: `coord.log` (the app: start-up, windows and connections) and `host.log` (the Coord host: folders, the watcher, remote access and pairings), each up to 1 MB with up to three older files. **About & updates** shows the version, the Electron, Chromium and Node.js versions, the system and the Coord home; **Copy system info** copies what a bug report needs, without the home's path.

Coord keeps its own data in the Coord home, `~/.coord` (or `COORD_HOME`), shared with the `coord` command: the planning folders in `planning/`, and the projects' order and state, the windows and their places, the theme, remote access and pairings, and statistics in the home database, `coord.db`. Electron's own files stay in its per-user folder (`%APPDATA%\Coord` on Windows, `~/.config/Coord` on Linux). Coord writes into a planning folder only when you create or rename a project, or change its folders.

## Develop

From the repository root, `npm ci`, then `npm run dev` starts Coord Dev: the app with hot reload, beside your installed Coord, on a copy of your Coord data, with a `dev-` plugin of its own in your agents ([Coord Dev](../CONTRIBUTING.md#coord-dev)); `npm run dev:home` starts it on a demo home instead. `npm run package` builds the installer or AppImage, and `npm run test:e2e` drives it. [Contributing](../CONTRIBUTING.md) covers set-up, the repository layout, the tests and the checks.
