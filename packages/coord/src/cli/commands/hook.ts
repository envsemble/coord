// `coord hook <event>`: Coord's part of a Claude Code or Codex session. Both harnesses send the
// event as JSON on stdin and read JSON from stdout. A hook never breaks a session: on any failure it
// prints nothing, exits 0 and notes the failure in the home's logs/hooks.log.
//
// SessionStart tells the agent the projects its folder belongs to and their active
// work. PostToolUse checks the files the agent edited in the home's planning folders (blocking with
// the problems so it fixes them), links the session to the work item it edits or calls a Coord tool
// on (in the home database). Stop (with
// StopFailure and Codex's Interrupt, which also end a turn) and SubagentStop record the work
// statistics of the work item the session is on from its log.
//
// A session is on one work item at a time, the one it last edited or called a Coord tool on: its
// state, live time and reports count there. When it moves to another, the one it leaves gets a
// report up to then, measured at the session's next turn end (or its end, or its next prompt), so the
// edit that moved it is not held up; one that cannot be measured then is tried again later, for a
// day. The hooks that only record its state (sessionState.ts) run on every tool call; bin/coord.js
// answers a PostToolUse with nothing to do (no Coord tool, no planning file) before this file loads.
// Only what each event needs is loaded: checking, measuring and the session's context load on use.
import { statSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { HomeDatabase, liveWindowMs, projectOf } from '../../home/database.ts';
import { homePlanningDirectory } from '../../home/home.ts';
import { coordHome } from '../../home/homePath.ts';
import { harnessOfTranscript } from '../../agents/activity.ts';
import type { Whereabouts } from '../../planning/projects/findProject.ts';
import { contradictions } from '../../planning/work/contradictions.ts';
import { resolveWorkId, workIdSource } from '../../planning/work/ids.ts';
import { workLink, workName } from '../../planning/work/links.ts';
import type { insertReport } from '../../planning/reports/reports.ts';
import type { PreparedReport } from '../../planning/reports/recordReport.ts';
import type { Output } from '../args.ts';
import { changesWork, isDevVariant } from './devSession.ts';
import { logFailure, pruneStamps, runsCoordWork, recordActivity, recordSession, sessionPattern, stateEvents, stateHook, type Activity, type ActivityDetails } from './sessionState.ts';

export interface HookInput {
  session_id?: string; transcript_path?: string; cwd?: string; hook_event_name?: string;
  tool_name?: string; tool_input?: unknown; tool_response?: unknown;
  agent_id?: string; agent_type?: string; agent_transcript_path?: string;
  /** Stop's: the text of the turn's last response (Claude Code and Codex). */
  last_assistant_message?: string;
}
/**
 * A work item the session touched (a session_work row): `linked` is when, so the session's first
 * report measures from then; `came` when the session last came to it, so a report counts only the
 * time the session was on it; and `amended` when it last edited the accepted plan, so a report
 * clears only what it counted.
 */
interface Link { id: number; projectRowId: number; planningFolder: string; workId: string; amending: boolean; linked: string; came: string; amended: string | null }
/** The session's links, and the one it is on: its focus. */
interface SessionLinks { session: string; transcriptPath: string | null; work: Link[]; on: Link | null; focus: number | null }

const fileTools = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
/** Events that end a turn: the harness's Stop, a turn that failed (Claude Code) and an interrupted one (Codex). */
const turnEnds = new Set(['Stop', 'StopFailure', 'Interrupt']);
const caseless = process.platform === 'win32' || process.platform === 'darwin';
const key = (value: string) => caseless ? value.toLowerCase() : value;
function inside(parent: string, child: string) {
  const relative = path.relative(key(parent), key(child));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}
const latest = (...values: string[]) => values.sort().at(-1)!;
/** How long a work item the session left waits for its report: a leave not measured within a day is let go. */
const leaveKeptMs = 24 * 60 * 60_000;

// ---- Session links (the home database's session and session_work) -------------------------------

/** The session's links; a new session's when it has none. */
function readLinks(database: HomeDatabase, session: string, transcriptPath: string | null): SessionLinks {
  const saved = database.db.prepare('SELECT transcript_path, focus FROM session WHERE id = ?').get(session) as { transcript_path: string | null; focus: number | null } | undefined;
  const rows = database.db.prepare('SELECT session_work.*, project.folder FROM session_work JOIN project ON project.id = session_work.project_id WHERE session_id = ? ORDER BY touched_at, session_work.id').all(session) as Record<string, unknown>[];
  const work = rows.map((row): Link => ({
    id: Number(row.id), projectRowId: Number(row.project_id), planningFolder: String(row.folder), workId: String(row.work_id), amending: Boolean(row.amending),
    linked: String(row.linked_at), came: String(row.focused_at ?? row.linked_at), amended: (row.amended_at as string | null) ?? null,
  }));
  return { session, transcriptPath: transcriptPath ?? saved?.transcript_path ?? null, work, on: work.find(item => item.id === saved?.focus) ?? null, focus: saved?.focus ?? null };
}
/** Record what the session's agent did at `at`, from a hook that loaded everything else too. */
const recordState = (database: HomeDatabase, home: string, links: SessionLinks, activity: Activity, at: string, details?: ActivityDetails) => recordActivity(database, home, links.session, links.transcriptPath, activity, at, liveWindowMs, details);
/**
 * A turn's end: the text of its last response (the hook's input has it: Claude Code and Codex send
 * it with Stop; else the end of a Claude Code log) and the session's latest title, from the log's end.
 */
async function turnEnd(input: HookInput, transcriptPath: string | null): Promise<{ message: string | null; title: string | null }> {
  const tail = transcriptPath ? await (await import('../../planning/reports/sessionLog.ts')).logTail(transcriptPath) : { message: null, title: null };
  const given = typeof input.last_assistant_message === 'string' && input.last_assistant_message.trim() ? input.last_assistant_message : null;
  return { message: given ?? tail.message, title: tail.title };
}
/**
 * Link the session to a work item (amending, when it edits an accepted plan), noting that it
 * touched it now; returns the link's row. Hooks of one session running at once (a slow Stop and a
 * PostToolUse) each change the links in a transaction of their own, so they never undo each
 * other's changes.
 */
function link(database: HomeDatabase, session: string, projectRowId: number, workId: string, amending: boolean, at: string): number {
  database.db.prepare('INSERT INTO session_work (session_id, project_id, work_id, linked_at, amending, amended_at, touched_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (session_id, project_id, work_id) DO UPDATE SET amending = max(amending, excluded.amending), amended_at = ifnull(excluded.amended_at, amended_at), touched_at = excluded.touched_at')
    .run(session, projectRowId, workId, at, amending ? 1 : 0, amending ? at : null, at);
  return Number((database.db.prepare('SELECT id FROM session_work WHERE session_id = ? AND project_id = ? AND work_id = ?').get(session, projectRowId, workId) as { id: number }).id);
}
/**
 * Measure the report of a work item the session was on, up to `at` and since it came there (or its
 * previous report there); null when it cannot be (noted in the log).
 */
async function prepareReport(home: string, links: SessionLinks, item: Link, at: string, event: string): Promise<PreparedReport | null> {
  try {
    const { prepareWorkReport } = await import('../../planning/reports/recordReport.ts');
    const prepared = await prepareWorkReport(item.planningFolder, item.workId, { session: links.session, at: new Date(at) }, { amending: item.amending, since: latest(item.linked, item.came), coordHome: home, ...links.transcriptPath && { transcriptPath: links.transcriptPath } });
    if (prepared.warnings.length) logFailure(home, event, new Error(item.workId + ': ' + prepared.warnings.join(' ')));
    return prepared;
  } catch (error) { logFailure(home, event, error); return null; }
}
/**
 * What a report's end changes besides the report: the session's time not yet reported counts from
 * then, so the report and the live count never both count it; and amending ends for the edits it
 * counted (one made while it was measured is counted by the next).
 */
function reported(database: HomeDatabase, session: string, item: Link, at: string) {
  database.db.prepare('UPDATE session SET counts_at = ? WHERE id = ? AND (counts_at IS NULL OR counts_at < ?)').run(at, session, at);
  if (item.amending) database.db.prepare('UPDATE session_work SET amending = 0 WHERE id = ? AND (amended_at IS NULL OR amended_at < ?)').run(item.id, at);
}
/**
 * Record a report up to `until`, unless another hook of the session (a Stop and a SubagentStop at
 * once) reported the work item for time this one measured too: that time counts once. A later report
 * there (the session came back to it before a leave was measured) is not this time, nor is a report
 * without measured time (one made with `coord work report` in the session). Returns whether
 * it was recorded; run in a transaction, which reads what the other hook wrote.
 */
function insertOnce(database: HomeDatabase, insert: typeof insertReport, session: string, item: Link, prepared: PreparedReport, until: string): boolean {
  const since = prepared.report.measured?.since ?? latest(item.linked, item.came);
  if (database.db.prepare("SELECT 1 FROM work_report WHERE project_id = ? AND work_id = ? AND session = ? AND at > ? AND measured_since IS NOT NULL AND measured_since < ? LIMIT 1").get(item.projectRowId, item.workId, session, since, until)) return false;
  insert(database, item.projectRowId, item.workId, prepared.report);
  return true;
}
/** Record a report in the same transaction as what changes with it. */
function recordReport(database: HomeDatabase, insert: typeof insertReport, session: string, item: Link, prepared: PreparedReport, at: string) {
  if (insertOnce(database, insert, session, item, prepared, at)) reported(database, session, item, at);
}
/**
 * The work items the session left whose reports are not measured yet (session_leave), oldest
 * first: each as the link it was then, measured from when it came there to when it left.
 */
function leftWork(database: HomeDatabase, session: string): { leave: number; item: Link; at: string }[] {
  const rows = database.db.prepare(`SELECT session_leave.id AS leave, session_leave.since, session_leave.at, session_leave.amending, session_work.id, session_work.project_id, session_work.work_id, project.folder
    FROM session_leave JOIN session_work ON session_work.id = session_leave.link JOIN project ON project.id = session_work.project_id
    WHERE session_work.session_id = ? ORDER BY session_leave.at, session_leave.id`).all(session) as Record<string, unknown>[];
  return rows.map(row => ({ leave: Number(row.leave), at: String(row.at), item: {
    id: Number(row.id), projectRowId: Number(row.project_id), planningFolder: String(row.folder), workId: String(row.work_id), amending: Boolean(row.amending),
    linked: String(row.since), came: String(row.since), amended: null,
  } }));
}
/** Measure the reports of the work items the session left, each up to when it left it; null for one that cannot be. */
const measureLeft = (home: string, links: SessionLinks, left: ReturnType<typeof leftWork>, event: string) => Promise.all(left.map(entry => prepareReport(home, links, entry.item, entry.at, event)));
/**
 * Record the reports of the work items the session left, in a transaction. A leave another hook of
 * the session reported meanwhile is gone; one that could not be measured stays for the session's next
 * hook that measures. A leave older than a day (its session gone, or its log never measurable) is let go.
 */
function recordLeft(database: HomeDatabase, insert: typeof insertReport, session: string, left: ReturnType<typeof leftWork>, reports: (PreparedReport | null)[], at: string) {
  left.forEach((entry, index) => {
    const prepared = reports[index];
    if (prepared && database.db.prepare('DELETE FROM session_leave WHERE id = ?').run(entry.leave).changes) insertOnce(database, insert, session, entry.item, prepared, entry.at);
  });
  database.db.prepare('DELETE FROM session_leave WHERE at < ?').run(new Date(Date.parse(at) - leaveKeptMs).toISOString());
}
/**
 * Report the work items the session left, from a hook that only records its state but can wait for
 * the measuring: its end (SessionEnd: after an interruption no turn's end comes) or its next prompt.
 */
export async function reportLeft(database: HomeDatabase, home: string, session: string, transcriptPath: string | null, event: string, at: string) {
  const left = leftWork(database, session);
  if (!left.length) return;
  const [{ insertReport }, reports] = await Promise.all([import('../../planning/reports/reports.ts'), measureLeft(home, readLinks(database, session, transcriptPath), left, event)]);
  database.transaction(() => recordLeft(database, insertReport, session, left, reports, at));
}

// ---- SessionStart -------------------------------------------------------------------------------

/**
 * The context of a session in no project's folders: the home's active projects (or how to make one),
 * and that the agent asks which one the work belongs to. Short, as every such session gets it.
 */
function contextOutsideProjects(where: Whereabouts): string {
  const folder = where.cwd;
  if (!where.projects.length) return `Coord: no project covers this folder (${folder}), and the Coord home (${where.home}) has no projects yet; when the user wants to plan, make one with their agreement (the Coord tool project_create, or coord project create), or the user makes one in the app.`;
  const lines = [`Coord: no project covers this folder (${folder}). Active projects in the Coord home:`];
  for (const project of where.projects.slice(0, 15)) lines.push(`- "${project.project}": ${project.planningFolder} (${project.work?.length ?? 0} active work ${project.work?.length === 1 ? 'item' : 'items'})`);
  if (where.projects.length > 15) lines.push(`- …and ${where.projects.length - 15} more.`);
  lines.push("When the work involves Coord (planning, recording, reviewing), ask the user which project it belongs to, or work across them; the Coord tool where lists each project's folders and active work.");
  return lines.join('\n');
}

/**
 * The context a session starts with: its projects, their planning folders and active work (plans
 * relative to the planning folder); outside them, the home's projects. How to plan is the Coord
 * tools' instructions, so it is not repeated here.
 */
export function sessionContext(where: Whereabouts): string {
  if (!where.matches.length) return contextOutsideProjects(where);
  const lines: string[] = [];
  for (const match of where.matches) {
    lines.push(`Coord project "${match.project}" for this folder: planning folder ${match.planningFolder}.`);
    if (!match.work.length) lines.push('No active work in this project.');
    else lines.push('Active work (plans relative to the planning folder):');
    for (const item of match.work.slice(0, 10)) {
      const doing = item.steps.filter(step => step.status === 'doing').map(step => step.title);
      // Work with no planning stage has no design: say so rather than "none".
      const state = [item.designStatus === 'none' ? 'no design' : item.designStatus, item.implementationStatus].filter(Boolean).join(', ');
      const turn = item.state ? `; ${item.state.kind === 'your_turn' ? 'your turn' : item.state.kind}${item.state.note ? ': ' + item.state.note : ''}` : '';
      // Work another project keeps has its plan in that project's planning folder.
      const plan = item.planningFolder ? path.join(item.planningFolder, ...(item.plan ?? item.path).split('/')) : item.plan ?? item.path;
      lines.push(`- ${item.workId} "${item.title}"${state ? ' (' + state + ')' : ''}: ${item.progress}${doing.length ? '; doing: ' + doing.join('; ') : ''}${item.blocked ? '; BLOCKED: ' + item.blocked : turn}. Plan: ${plan}`);
    }
    if (match.work.length > 10) lines.push(`- …and ${match.work.length - 10} more (Coord tool where).`);
    if (match.work.some(item => item.planningFolder)) lines.push('Work named with a project (such as envui:work-0048) is in this project too, but that project keeps it: give the Coord tools that name.');
    // How to name work to the user so a click opens it in Coord, with this project's own work as the example.
    const own = match.work.find(item => !item.planningFolder), project = path.basename(match.planningFolder);
    const name = own && workName(project, own.workId), link = own && workLink(project, own.workId);
    if (own && name && link) lines.push(`When you name work to the user, link it so a click opens it in Coord: [${name} ${own.title}](${link}) (the planning folder's name, #, the work item's number and its part's; ${own.workId} is ${name.slice(name.indexOf('#'))}). The Coord tools' answers carry each work item's link.`);
  }
  // What no longer adds up in the projects' work, for the agent to bring up and fix.
  const found = where.matches.flatMap(match => contradictions(match.work).map(line => (where.matches.length > 1 ? match.project + ': ' : '') + line));
  if (found.length) lines.push("Contradictions in the project's work: bring them up with the user once, briefly, and fix what the evidence settles:", ...found.slice(0, 10).map(line => '- ' + line));
  if (where.matches.length > 1) lines.push(`Several projects cover this folder (${where.matches.map(match => match.project).join(', ')}): before planning, ask the user which project to plan in, and give its planning folder to the Coord tools.`);
  return lines.join('\n');
}

// ---- PostToolUse --------------------------------------------------------------------------------

/** Every string in a value, however deep (patches hide in the tool input's fields). */
function strings(value: unknown, depth = 0): string[] {
  if (typeof value === 'string') return [value];
  if (depth > 6 || !value || typeof value !== 'object') return [];
  return (Array.isArray(value) ? value : Object.values(value)).flatMap(item => strings(item, depth + 1));
}
/** The files a tool call edited: Claude's file tools name them; a patch (Codex's apply_patch) names them in its headers. */
export function editedFiles(input: HookInput): string[] {
  const files: string[] = [];
  const toolInput = input.tool_input as Record<string, unknown> | undefined;
  if (fileTools.has(input.tool_name ?? '') && toolInput) {
    for (const field of ['file_path', 'notebook_path']) if (typeof toolInput[field] === 'string') files.push(toolInput[field] as string);
  }
  for (const text of strings(input.tool_input)) {
    for (const match of text.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+?)\s*$|^\*\*\* Move to: (.+?)\s*$/gm)) files.push(match[1] ?? match[2]);
  }
  const base = input.cwd && path.isAbsolute(input.cwd) ? input.cwd : process.cwd();
  return [...new Set(files.map(file => path.resolve(base, file)))];
}

/** A work item a tool call or a command was about: its ID, the planning folder given with it, and its name with a project (`envui:work-0048`) when it was named so. */
interface About { workId: string; planningFolder: string | null; named?: string }
/** A work item as a call names it: its own ID, or one with the project that keeps it before a colon. */
const namedWork = new RegExp('^(?:[^:\\\\/\\s][^:\\\\/]{0,99}:)?(' + workIdSource + ')$');

/**
 * The work items a shell command changed through the coord command (runsCoordWork): each `coord
 * work <operation> <work-id>` in its input (also named with its project, `envui:work-0048`), and for
 * `coord work create` the work item its output names; with the planning folder its
 * `--planning-dir` names, when that is a full path.
 */
export function shellWork(input: HookInput): About[] {
  if (!runsCoordWork(input)) return [];
  const command = strings(input.tool_input).join('\n');
  const found: About[] = [];
  const folder = /--planning-dir\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(command);
  const given = folder ? folder[1] ?? folder[2] ?? folder[3] : null;
  const planningFolder = given && path.isAbsolute(given) ? given : null;
  for (const match of command.matchAll(/\bcoord(?:\.js|\.cmd)?["']?\s+work\s+(?!(?:status|search|report)\b)(?:step\s+\w+\s+|\w+\s+)["']?((?:[^:\\/\s"'][^:\\/\s"']{0,99}:)?(work-[0-9]{4,}(?:-[1-9][0-9]*)?))\b/g)) found.push({ workId: match[2], planningFolder, ...match[1] !== match[2] && { named: match[1] } });
  if (/\bcoord(?:\.js|\.cmd)?["']?\s+work\s+create\b/.test(command)) {
    for (const text of strings(input.tool_response)) for (const match of text.matchAll(/"workId"\s*:\s*"(work-[0-9]{4,}(?:-[1-9][0-9]*)?)"/g)) found.push({ workId: match[1], planningFolder });
  }
  return found;
}

/** The work item a Coord tool call was about: from its input, else from its result. */
function toolWork(input: HookInput): About | null {
  const toolInput = (input.tool_input ?? {}) as Record<string, unknown>;
  let workId = typeof toolInput.work === 'string' ? toolInput.work : null;
  let planningFolder = typeof toolInput.planningFolder === 'string' ? toolInput.planningFolder : null;
  for (const text of strings(input.tool_response)) {
    if (workId && planningFolder) break;
    try {
      const value = JSON.parse(text) as { workId?: unknown; planningFolder?: unknown };
      if (!workId && typeof value?.workId === 'string') workId = value.workId;
      if (!planningFolder && typeof value?.planningFolder === 'string') planningFolder = value.planningFolder;
    } catch { /* Not the result. */ }
  }
  const response = input.tool_response as { workId?: unknown; planningFolder?: unknown } | undefined;
  if (!workId && typeof response?.workId === 'string') workId = response.workId;
  if (!planningFolder && typeof response?.planningFolder === 'string') planningFolder = response.planningFolder;
  // Named with its project, it is that project's work: the result says in which planning folder.
  const own = workId === null ? null : namedWork.exec(workId)?.[1] ?? null;
  return own ? { workId: own, planningFolder, ...own !== workId && { named: workId! } } : null;
}

interface Registered { id: string; path: string; current_plan: string | null }
async function registered(root: string): Promise<Registered[]> {
  const registry = JSON.parse((await readFile(path.join(root, 'planning.json'), 'utf8')).replace(/^﻿/, '')) as { work_items?: Registered[] };
  return Array.isArray(registry.work_items) ? registry.work_items.filter(item => typeof item?.id === 'string' && typeof item.path === 'string') : [];
}
/** The ID a name of work leads to in a planning folder (its own, or the part a former ID now names); null when it registers none. */
async function registeredAs(root: string | null, workId: string): Promise<string | null> {
  if (root === null) return null;
  // Through the registry's reader, which moves a folder of the earlier version forward first.
  try { const { readRegistry } = await import('../../planning/registry/registry.ts'); return resolveWorkId(await readRegistry(root), workId); } catch { return null; }
}

interface LinkRequest { planningFolder: string; workId: string; amending: boolean }

async function postToolUse(input: HookInput, home: string, links: SessionLinks): Promise<{ output: object | null; requests: LinkRequest[] }> {
  const requests: LinkRequest[] = [];
  // Tools that change a work item link it; reading (work_status, work_search) leaves the session where it is.
  // So does the coord command run in a shell (shellWork), the last work item it names last.
  const tool = changesWork(input.tool_name ?? '', isDevVariant());
  const changed = tool ? [toolWork(input)].filter(about => about !== null) : shellWork(input);
  if (changed.length) {
    const { resolvePlanningFolder, resolveWork } = await import('../../planning/projects/findProject.ts');
    // Where the work is: the project it is named with, else the session's.
    const folderOf = (about: About) => (about.named ? resolveWork({ cwd: input.cwd ?? process.cwd(), home, work: about.named }).then(found => found.root)
      : resolvePlanningFolder({ cwd: input.cwd ?? process.cwd(), home, work: about.workId })).catch(() => null);
    for (const about of changed) {
      // A tool's result names the work it changed and where. The link carries the ID as the folder's registry writes it.
      if (tool) {
        const root = about.planningFolder ?? await folderOf(about);
        if (root) requests.push({ planningFolder: root, workId: await registeredAs(root, about.workId) ?? about.workId, amending: false });
        continue;
      }
      // The planning folder named, if it registers the work (a shell's path may not be this system's, as Git Bash's /c/…), else the session's.
      const named = about.planningFolder !== null && await registeredAs(about.planningFolder, about.workId) !== null ? about.planningFolder : null;
      const root = named ?? await folderOf(about);
      // A work item the planning folder does not register (a mistyped command) links nothing.
      const workId = await registeredAs(root, about.workId);
      if (root && workId !== null) requests.push({ planningFolder: root, workId, amending: false });
    }
  }
  const base = await realpath(homePlanningDirectory(home)).catch(() => null);
  if (!base) return { output: null, requests };
  const files: { root: string; relative: string; absolute: string }[] = [];
  for (const absolute of editedFiles(input)) {
    const resolved = await realpath(absolute).catch(() => absolute);
    if (!inside(base, resolved)) continue;
    const name = path.relative(base, resolved).split(path.sep)[0];
    const root = path.join(base, name);
    // Only planning folders are checked: a folder being set up (no planning.json yet) or notes beside them are not.
    if (!statSync(path.join(root, 'planning.json'), { throwIfNoEntry: false })?.isFile()) continue;
    files.push({ root, relative: path.relative(root, resolved).split(path.sep).join('/'), absolute: resolved });
  }
  if (!files.length) return { output: null, requests };
  const problems: string[] = [], warnings: string[] = [];
  const [{ checkPaths }, { parseFrontmatter }] = await Promise.all([import('../../planning/check/checkPaths.ts'), import('../../planning/check/check.ts')]);
  for (const result of await checkPaths(files.map(file => file.absolute))) {
    problems.push(...result.errors.map(message => path.basename(result.planningFolder) + ': ' + message));
    warnings.push(...result.warnings.map(message => path.basename(result.planningFolder) + ': ' + message));
  }
  for (const file of files) {
    const work = await registered(file.root).catch(() => [] as Registered[]);
    const owner = work.filter(item => file.relative === item.path || file.relative.startsWith(item.path.replace(/\/+$/, '') + '/')).sort((a, b) => b.path.length - a.path.length)[0];
    if (!owner) continue;
    let amending = false;
    if (owner.current_plan === file.relative) {
      try { amending = parseFrontmatter(await readFile(file.absolute, 'utf8'))?.design_status === 'accepted'; } catch { /* An unreadable header is reported by the check. */ }
    }
    requests.push({ planningFolder: file.root, workId: owner.id, amending });
  }
  // Warnings (such as an active plan without a summary) are said without stopping the agent.
  if (!problems.length) return { output: warnings.length ? { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: 'Coord checked the planning files you edited; consider:\n' + warnings.map(warning => '- ' + warning).join('\n') } } : null, requests };
  const reason = 'Coord found problems in the planning files you edited; fix them:\n' + problems.map(problem => '- ' + problem).join('\n');
  return { output: { decision: 'block', reason, hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: reason } }, requests };
}

// ---- Stop and SubagentStop ----------------------------------------------------------------------

/**
 * Handle one hook event; returns what to print (nothing for most events). `at` is when the hook
 * started: state changes and reports are dated by it.
 */
export async function runHook(event: string, text: string, environment: NodeJS.ProcessEnv = process.env, at = new Date().toISOString()): Promise<string> {
  if (stateEvents.has(event)) { await stateHook(event, text, Date.parse(at), environment); return ''; }
  const home = coordHome(undefined, environment);
  let database: HomeDatabase | null = null;
  try {
    const input = JSON.parse(text || '{}') as HookInput;
    const session = typeof input.session_id === 'string' && sessionPattern.test(input.session_id) ? input.session_id : null;
    const transcriptPath = typeof input.transcript_path === 'string' ? input.transcript_path : null;
    // A subagent's hook (Claude Code names the subagent; the session is its main agent's).
    const agent = typeof input.agent_id === 'string' && sessionPattern.test(input.agent_id) ? input.agent_id : null;
    // As the user sends a message: the choices they made on slates since the session last heard
    // (PageChoices is the event's name in plugins from before slates).
    if (event === 'SlateChoices' || event === 'PageChoices') {
      const { slateChoicesNotice } = await import('./slateChoices.ts');
      const notice = await slateChoicesNotice(input, home, sessionPattern);
      return notice ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: notice } }) : '';
    }
    if (event === 'SessionStart') {
      pruneStamps(home);
      const { findPlanning } = await import('../../planning/projects/findProject.ts');
      const context = sessionContext(await findPlanning(input.cwd ?? process.cwd(), { home }));
      return JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } });
    }
    if (!session || !(event === 'PostToolUse' || event === 'SubagentStop' || turnEnds.has(event))) return '';
    database = HomeDatabase.open(home);
    const links = readLinks(database, session, transcriptPath);
    if (event === 'PostToolUse') {
      const { output, requests } = await postToolUse(input, home, links);
      if (!requests.length) return output ? JSON.stringify(output) : '';
      const projects = await Promise.all(requests.map(request => projectOf(database!, request.planningFolder)));
      // The session is on the last work item it touched; the one it leaves gets its report up to now, at the turn's end.
      const target = requests.at(-1)!, targetProject = projects.at(-1)!.id;
      const left = links.on && !(links.on.projectRowId === targetProject && links.on.workId === target.workId) ? links.on : null;
      database.transaction(() => {
        recordSession(database!, session, harnessOfTranscript(transcriptPath), transcriptPath, at, typeof input.cwd === 'string' ? input.cwd : null);
        const rows = requests.map((request, index) => link(database!, session, projects[index].id, request.workId, request.amending, at));
        const focus = (database!.db.prepare('SELECT focus FROM session WHERE id = ?').get(session) as { focus: number | null }).focus;
        if (focus !== rows.at(-1)) {
          database!.db.prepare('UPDATE session SET focus = ? WHERE id = ?').run(rows.at(-1)!, session);
          if (left || !links.on || focus !== links.focus) database!.db.prepare('UPDATE session_work SET focused_at = ? WHERE id = ?').run(at, rows.at(-1)!);
        }
        // The work item it left is measured up to now by the session's next hook that measures (its
        // session_leave row keeps that time until then), and its time not yet reported counts from now
        // on, for the work item it is on now. Another hook of the session that moved it on meanwhile left it.
        if (left && focus === links.focus) {
          database!.db.prepare('INSERT INTO session_leave (link, since, at, amending) VALUES (?, ?, ?, ?)').run(left.id, latest(left.linked, left.came), at, left.amending ? 1 : 0);
          reported(database!, session, left, at);
        }
      });
      return output ? JSON.stringify(output) : '';
    }
    // A turn's end waits for the person from now, at once; its report follows, and the time not yet
    // reported stays counted (to when it began to wait) until the report counts it instead.
    if (turnEnds.has(event)) {
      const end = links.on ? await turnEnd(input, links.transcriptPath) : { message: null, title: null };
      recordState(database, home, links, 'stop', at, { cwd: typeof input.cwd === 'string' ? input.cwd : null, message: end.message });
      if (end.title) database.db.prepare('UPDATE session SET title = ? WHERE id = ?').run(end.title, session);
    }
    // The work items the session left since are reported first, each up to when it left it.
    const left = leftWork(database, session);
    if (!links.on && !left.length) return '';
    const { insertReport } = await import('../../planning/reports/reports.ts');
    const reports = await measureLeft(home, links, left, event);
    const report = links.on && await prepareReport(home, links, links.on, at, event);
    database.transaction(() => {
      recordLeft(database!, insertReport, session, left, reports, at);
      if (report) recordReport(database!, insertReport, session, links.on!, report, at);
      // A subagent stopping only says the session is still seen.
      if (event === 'SubagentStop') recordState(database!, home, links, null, at);
    });
    return '';
  } catch (error) {
    logFailure(home, event, error);
    return '';
  } finally { database?.close(); }
}

/** Run `coord hook <event>` on its input (read from stdin unless bin/coord.js read it already); `at` is when it started. */
export async function hook(args: string[], out: Output, input: string | null = null, at = new Date().toISOString()) {
  try {
    const event = args[0] ?? '';
    let text = input ?? '';
    if (input === null && !process.stdin.isTTY) for await (const chunk of process.stdin) text += chunk;
    const output = await runHook(event, text, process.env, at);
    if (output) out.stdout(output);
  } catch (error) { logFailure(coordHome(), args[0] ?? '', error); }
  return 0;
}
