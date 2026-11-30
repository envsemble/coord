// `coord mcp`: the planning-state operations for an agent harness, over stdio. The same operations
// as the work commands, called in-process. Prose (plans, glossaries, the final-review list) and diagrams are
// files agents edit directly, so there are no tools for them.
// Every definition and result lands in the agent's context, so both stay lean: the rules are stated
// once in the instructions, and a result carries what the agent needs after the call (see `shaped`).
import { createRequire } from 'node:module';
import path from 'node:path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  acceptWork, addSteps, proposeSteps, projectTags, searchWork, createWork, findPlanning, DatabaseVersionError, PlanningNotFoundError, removeStep, renameStep, reopenWork, finishWork,
  resolvePlanningFolder, resolveWork, setState, setStepStatus, startWork, updateWork, WorkError, workStatus, type LedgerStepStatus,
} from '../../planning/index.ts';
import type { Whereabouts } from '../../planning/projects/findProject.ts';
import type { WorkResult } from '../../planning/work/work.ts';
import { workIdSource } from '../../planning/work/ids.ts';
import { agentOfClient, noteActivity } from '../../agents/activity.ts';
import { coordHome } from '../../home/homePath.ts';
import { parseOptions, UsageError, wantsHelp, type Output } from '../args.ts';
import { createHomeProject } from './planning.ts';

/**
 * The command's version, read when the server starts: the desktop app bundles this module (its host
 * runs the tools for slates), where no package.json sits at this path, so it is never read on load.
 */
const commandVersion = () => (createRequire(import.meta.url)('../../../package.json') as { version: string }).version;

const instructions = "Coord keeps plans in projects: planning folders in the Coord home (~/.coord/planning). A session in one of a project's folders (the deepest wins when they nest), or in its planning folder, belongs to that project; where lists the projects and their active work. "
  + 'When several projects match, ask the user which one to plan in and pass its planningFolder; when none does, ask which project the work belongs to. '
  + 'Ask the user before project_create or work_create (a follow-up of work they handed you to finish without them you create yourself), and open work items only for work big enough to plan; small tasks stay plain coding. '
  + 'Change planning state (work items, steps, state, closing) only through these tools; edit plan prose, glossaries and diagrams directly as files in the planning folder. '
  + "Say whose turn a work item is with state, whenever it changes: working while you work on it, your_turn when you stop for the user (with what they are to do), waiting while it waits on a PR's checks or something else, blocked with why; Coord shows it to the user and never guesses it. "
  + 'When work continues other work (follow-ups moved off work that is closing, a next phase), record the handoff with continues. '
  + 'A work item has a number and is made of parts: work-0023 is its first part (shown #0023-1), work-0023-2 its second. When one task is better planned as several ordered pieces, each with its own plan and steps, make them parts of one work item (work_create with partOf; work_update with partOf for work that exists). '
  + "When work involves several projects, say which it is in with projects (work_create, work_update), for the whole and for each part; where then lists it in each of them, named project:work-0023 when another project keeps it: give the tools that name. "
  + "Tag work with what it will be searched for later: the release it ships in and the areas it touches, reusing the project's tags (where and work_update count them). "
  + 'Answer questions about past work with work_search. '
  + "When you name a work item to the user, write it as a link that opens it in Coord: [name title](link), with the name (such as coord#0023-1) and the link the tools' answers give. "
  + 'In planning files, write PRs and issues as owner/repo#N and commits as owner/repo@hash (or their URLs), naming the repository yourself, so Coord links them. '
  + 'The tools never commit; commit planning changes yourself.';

const planningFolder = { type: 'string', description: "The project's planning folder, an absolute path; needed only when several projects or none cover your folder." };
const cwd = { type: 'string', description: "Your folder, when it isn't the session's." };
/** A work item of the project the call works in. */
const localWork = { type: 'string', pattern: '^' + workIdSource + '$' };
/** The work item a call is about: also one another project keeps, named with that project. */
const work = { type: 'string', pattern: '^(?:[^:\\\\/\\s][^:\\\\/]{0,99}:)?' + workIdSource + '$', description: "work-0023 (a work item's first part), work-0023-2 (a later part), or project:work-0023 for work another project keeps (its planning folder's name), as where lists it." };
const projects = (description: string) => ({ type: 'array', items: { type: 'string' }, description });
const titles = (description?: string) => ({ type: 'array', items: { type: 'string' }, ...description && { description } });
const continues = titles("Work items it continues: work-0023, or project:work-0023 in another project (its planning folder's name).");
const object = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties: { ...properties, planningFolder, cwd }, required, additionalProperties: false });

/** What each action of the step tool takes, and how to say so when a call gets it wrong. */
const stepFields = {
  add: { fields: ['steps'], needs: 'steps, a non-empty list of titles' },
  propose: { fields: ['steps'], needs: 'steps, a list of titles (empty removes the proposed steps)' },
  set: { fields: ['step', 'status'], needs: 'step (its title) and status (todo, doing or done)' },
  rename: { fields: ['step', 'to'], needs: 'step (its title) and to (the new title)' },
  remove: { fields: ['step'], needs: 'step (its title)' },
} as const;
type StepAction = keyof typeof stepFields;
const filled = (value: unknown) => typeof value === 'string' && value.trim() !== '';
const stepValid: Record<string, (value: unknown) => boolean> = {
  steps: value => Array.isArray(value) && value.length > 0 && value.every(filled), step: filled, to: filled, status: value => ['todo', 'doing', 'done'].includes(value as string),
};

/** The step tool's action, refused unless the call gives exactly that action's fields, each well formed. */
function stepAction(input: Arguments): StepAction {
  const action = input.action as StepAction;
  if (typeof action !== 'string' || !Object.hasOwn(stepFields, action)) throw new WorkError('Give the step tool an action: add, propose, set, rename or remove.');
  const { fields, needs } = stepFields[action];
  const others = Object.keys(stepValid).filter(field => input[field] !== undefined && !(fields as readonly string[]).includes(field));
  const valid = (field: string) => action === 'propose' && field === 'steps' ? Array.isArray(input.steps) && input.steps.every(filled) : stepValid[field](input[field]);
  if (others.length || fields.some(field => !valid(field))) throw new WorkError(`The step action ${action} needs ${needs}` + (others.length ? `, and not ${others.join(' or ')}.` : '.'));
  return action;
}

interface Arguments { planningFolder?: string; cwd?: string; work?: string; [key: string]: unknown }
interface Tool { name: string; description: string; inputSchema: Record<string, unknown>; run(root: string, input: Arguments): Promise<unknown> }

const tools: Tool[] = [
  {
    name: 'where',
    description: 'The projects your folder belongs to (matches: planning folder and active work with steps and blocked), and every active project in the home (projects: planning folder, folders, and the active work of the others in brief). Call it when you need your work\'s plan or ledger and have no Coord session context.',
    inputSchema: { type: 'object', properties: { cwd }, additionalProperties: false },
    run: async (_, input) => leanWhere(await findPlanning(input.cwd!)),
  },
  {
    name: 'project_create',
    description: 'Ask the user first. Create a project in the Coord home: a planning folder, its own Git repository, covering the folders given. Check with where that none covers them yet.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['name', 'folders'], properties: {
        name: { type: 'string' },
        folders: { type: 'array', items: { type: 'string' }, description: 'Absolute paths of the folders it covers; may be empty.' },
      },
    },
    run: (_, input) => {
      if (!Array.isArray(input.folders)) throw new WorkError('Give the folders the project covers as a list (it may be empty).');
      return createHomeProject({ name: input.name as string, folders: input.folders as string[] });
    },
  },
  {
    name: 'work_status', description: 'A work item\'s plan statuses and dates, steps, blocked and statistics.',
    inputSchema: object({ work }, ['work']), run: (root, input) => workStatus(root, input.work!),
  },
  {
    name: 'work_create',
    description: 'Ask the user first; only for work big enough to plan. Create a work item: active/NNNN-slug/ with plan.md (its header holds the summary) and a ledger of its steps. Give the steps that fit the work: it starts in progress on them (the first doing, state working), has no design to accept, and closes as complete once they are done. Only when a design is to be settled with the user and accepted (as coord grill does), give planning: true: the plan is then a draft, its ledger the planning stage (Understand the request, doing; Settle the design; Write the plan; Accepted), and the steps given are proposed until work_start. Then write the plan body directly, and keep the summary and steps true.',
    inputSchema: object({ title: { type: 'string' }, summary: { type: 'string', description: 'Two or three plain sentences, on one line: what the work is, why, and where it stands.' }, steps: titles('Its first steps, one per meaningful deliverable (research, a release chore and a feature need different ones); with planning, proposed until work_start.'), planning: { type: 'boolean', description: 'A planning stage: a design to settle with the user and accept before it starts. Leave it out for work with nothing to decide.' }, slug: { type: 'string', description: 'Folder name after the number; derived from the title by default.' }, continues, tags: titles('Its first tags, such as ["search"].'), partOf: { ...work, description: "The work item it is a part of, named by any of its parts: it becomes that work item's next part (work-0023-3), in its planning folder." }, projects: projects("The projects it is in, by their planning folders' names, such as [\"envui\", \"internal\"], when they are not just the project that keeps it.") }, ['title']),
    run: (root, input) => createWork(root, { title: input.title as string, slug: (input.slug as string | undefined) ?? null, summary: (input.summary as string | undefined) ?? null, steps: (input.steps as string[] | undefined) ?? null, planning: (input.planning as boolean | undefined) ?? null, continues: (input.continues as string[] | undefined) ?? null, tags: (input.tags as string[] | undefined) ?? null, partOf: (input.partOf as string | undefined) ?? null, projects: (input.projects as string[] | undefined) ?? null }),
  },
  {
    name: 'state',
    description: "Say whose turn the work is, whenever it changes: planning or working while you are on it; waiting while it waits on a PR's checks or reviews or something else (note: what); your_turn when you stop for the user (note: what they are to do, such as \"Merge owner/repo#12\" or \"Try the new hub\"; slate: the slate they are to look at or decide on, when the ask is on one); blocked (note: why). Coord shows it to the user as is and never changes it itself, so keep it true; the next state clears the slate.",
    inputSchema: object({ work, kind: { type: 'string', enum: ['planning', 'working', 'waiting', 'your_turn', 'blocked'] }, note: { type: 'string', description: 'One line: what for. Needed for waiting, your_turn and blocked.' }, slate: { type: 'string', description: "With your_turn only: the name of the work item's slate the user is to look at or decide on (its folder in slates/), so Coord offers it with the note." } }, ['work', 'kind']),
    run: (root, input) => setState(root, input.work!, { kind: input.kind as string, note: (input.note as string | undefined) ?? null, slate: (input.slate as string | undefined) ?? null }),
  },
  {
    name: 'work_update',
    description: "Change a work item's tags (add, remove: lowercase letters, digits, dots and hyphens), the work it continues (replacing it; an empty list records none), the work item it is a part of (it becomes that work item's next part and takes its number; its old ID still names it) or the projects it is in (replacing them; an empty list leaves it in the project that keeps it). Returns its tags and the project's, with counts, when tags change.",
    inputSchema: object({ work, addTags: titles(), removeTags: titles(), continues, partOf: { ...localWork, description: 'The work item of the same project it becomes a part of, named by any of its parts.' }, projects: projects("The projects it is in, by their planning folders' names, such as [\"envui\", \"internal\"].") }, ['work']),
    run: (root, input) => updateWork(root, input.work!, { addTags: input.addTags as string[] | undefined, removeTags: input.removeTags as string[] | undefined, continues: input.continues as string[] | undefined, partOf: input.partOf as string | undefined, projects: input.projects as string[] | undefined }),
  },
    {
    name: 'work_search', description: "Find the project's work items, archived included, by tags (all of them) and words in their titles, summaries and tags.",
    inputSchema: object({ query: { type: 'string' }, tags: titles(), status: { type: 'string', enum: ['open', 'closed', 'all'] } }),
    run: async (root, input) => ({ planningFolder: root, work: await searchWork(root, { query: input.query as string | undefined, tags: input.tags as string[] | undefined, status: input.status as 'open' | 'closed' | 'all' | undefined }) }),
  },
  {
    name: 'work_accept', description: 'Record that the user agreed to the plan of work with a planning stage: design accepted today, planning steps done. Work without one has nothing to accept.',
    inputSchema: object({ work }, ['work']), run: (root, input) => acceptWork(root, input.work!),
  },
  {
    name: 'work_start',
    description: 'Start implementing an accepted plan (work with a planning stage): its agreed steps (one per meaningful deliverable) go after the planning steps as todo, replacing the proposed ones; without steps, the proposed steps become them. Commit the plan first.',
    inputSchema: object({ work, steps: { ...titles(), minItems: 1 } }, ['work']), run: (root, input) => startWork(root, input.work!, { steps: input.steps as string[] | undefined }),
  },
  {
    name: 'step',
    description: "Change the ledger's steps. add: append todo steps when agreed scope grows (planning steps while a draft is planned, before work_start; the work's steps otherwise). propose: while a draft is planned, replace the plan's proposed implementation steps (shown as proposed until work_start). set: move a step to todo, doing or done as work on it starts or finishes. rename: retitle a step, keeping its place and status. remove: drop a step that was transferred or dropped; tell the user why.",
    inputSchema: object({ work, action: { type: 'string', enum: Object.keys(stepFields) }, steps: titles('For add and propose.'), step: { type: 'string', description: 'For set, rename and remove: the title as the ledger has it.' }, status: { type: 'string', enum: ['todo', 'doing', 'done'], description: 'For set.' }, to: { type: 'string', description: 'For rename: the new title.' } }, ['work', 'action']),
    run: (root, input) => {
      const action = stepAction(input);
      if (action === 'add') return addSteps(root, input.work!, input.steps as string[]);
      if (action === 'propose') return proposeSteps(root, input.work!, input.steps as string[]);
      if (action === 'set') return setStepStatus(root, input.work!, input.step as string, input.status as LedgerStepStatus);
      if (action === 'rename') return renameStep(root, input.work!, input.step as string, input.to as string);
      return removeStep(root, input.work!, input.step as string);
    },
  },
  {
    name: 'work_close',
    description: "Close the work and move it to archive/, with its outcome: complete (refused with the open items unless every step is done and nothing is blocked), abandoned (with the reason, which goes into the plan's Outcome) or superseded (supersededBy names the replacement). Close once the outcome is reached; ask the user first unless they handed you the work to finish without them.",
    inputSchema: object({ work, outcome: { type: 'string', enum: ['complete', 'abandoned', 'superseded'] }, supersededBy: { ...localWork, description: 'The work item of the same project that replaces it.' }, reason: { type: 'string' } }, ['work']),
    run: (root, input) => finishWork(root, input.work!, { outcome: (input.outcome as 'complete' | 'abandoned' | 'superseded' | undefined) ?? null, supersededBy: (input.supersededBy as string | undefined) ?? null, reason: (input.reason as string | undefined) ?? null }),
  },
    {
    name: 'work_reopen', description: 'Reopen archived work: back to active/, in progress, with the new steps as todo.',
    inputSchema: object({ work, steps: titles() }, ['work', 'steps']), run: (root, input) => reopenWork(root, input.work!, { steps: input.steps as string[] }),
  },
];

/**
 * `where` for the agent: the work's folder only when its plan does not name it, the tags of the
 * matching projects, and the other projects' summaries only when no project matches, as the agent
 * then chooses among them.
 */
async function leanWhere(where: Whereabouts) {
  const matches = await Promise.all(where.matches.map(async match => {
    const tags = await projectTags(match.planningFolder).catch(() => ({}));
    return { ...match, work: match.work.map(({ path: folder, ...item }) => item.plan?.startsWith(folder + '/') ? item : { path: folder, ...item }), ...Object.keys(tags).length && { tags } };
  }));
  const projects = matches.length ? where.projects.map(({ work, ...project }) => work ? { ...project, work: work.map(({ summary: _, ...item }) => item) } : project) : where.projects;
  return { ...where, matches, projects };
}

/** Tools that change only a work item's steps or blocked: their result is the ledger's state. */
const ledgerTools = new Set(['step']);

/** What the agent needs after a call: the ledger's state after a step change, the status without statistics after a lifecycle change. */
function shaped(name: string, value: unknown) {
  if (name === 'work_status' || !value || typeof value !== 'object' || !('statistics' in value)) return value;
  const { statistics: _, changed, warnings, ...status } = value as WorkResult;
  const notes = warnings.length ? { warnings } : {};
  if (ledgerTools.has(name)) return { planningFolder: status.planningFolder, workId: status.workId, steps: status.steps, progress: status.progress, blocked: status.blocked, ...notes };
  if (name === 'work_update' && (value as { projectTags?: unknown }).projectTags && !('continues' in (value as object)) && !('partOf' in (value as object)) && !('projects' in (value as object))) return { planningFolder: status.planningFolder, workId: status.workId, tags: status.tags, projectTags: (value as unknown as { projectTags: unknown }).projectTags, ...notes };
  return { ...status, changed, ...notes };
}

/** Tools about the home rather than one planning folder. */
const homeTools = new Set(['where', 'project_create']);

/** Run a tool call; a refusal is a tool error the agent can read and act on. */
export async function callTool(name: string, input: Arguments) {
  const tool = tools.find(item => item.name === name);
  if (!tool) return { isError: true, content: [{ type: 'text', text: 'Unknown tool: ' + name }] };
  try {
    const base = input.cwd && path.isAbsolute(input.cwd) ? input.cwd : process.cwd();
    // The work item the call is about says where it is: named with its project (project:work-0023), it is in that project's planning folder; a new part goes where its group is.
    const about = typeof input.work === 'string' ? 'work' : name === 'work_create' && typeof input.partOf === 'string' ? 'partOf' : null;
    let root = '';
    const given: Arguments = { ...input, cwd: base };
    if (!homeTools.has(name)) {
      if (about) { const found = await resolveWork({ planningFolder: input.planningFolder, cwd: base, work: input[about] as string }); root = found.root; given[about] = found.work; }
      else root = await resolvePlanningFolder({ planningFolder: input.planningFolder, cwd: base, work: null });
    }
    const value = shaped(name, await tool.run(root, given));
    return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value as Record<string, unknown> };
  } catch (error) {
    if (!(error instanceof WorkError || error instanceof PlanningNotFoundError || error instanceof DatabaseVersionError)) throw error;
    const problems = error instanceof WorkError ? error.problems : [];
    return { isError: true, content: [{ type: 'text', text: [error.message, ...problems.map(item => '- ' + item)].join('\n') }] };
  }
}

export function createMcpServer() {
  const server = new Server({ name: 'coord', version: commandVersion() }, { capabilities: { tools: {} }, instructions });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) }));
  // The first tool call notes which agent uses Coord's tools (by the name its client gave), once:
  // the app warns when an agent's sessions use them but its hooks never run.
  let noted = false;
  server.setRequestHandler(CallToolRequestSchema, async request => {
    if (!noted) {
      noted = true;
      const agent = agentOfClient(server.getClientVersion()?.name);
      if (agent) noteActivity(coordHome(undefined, process.env), agent, 'mcp');
    }
    return callTool(request.params.name, (request.params.arguments ?? {}) as Arguments) as never;
  });
  return server;
}

/** Serve until the harness closes stdin. */
export async function serveMcp(args: string[], out: Output) {
  const line = 'Usage: coord mcp';
  if (wantsHelp(args)) { out.stdout(line); return 0; }
  const { positional } = parseOptions(args, { values: [] }, line);
  if (positional.length) throw new UsageError('unrecognized arguments: ' + positional.join(' '), line);
  await createMcpServer().connect(new StdioServerTransport(process.stdin, process.stdout));
  return 0;
}
