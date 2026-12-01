// The planning-state operations: create and register work, accept its design, start implementation
// with its steps, change them and `blocked`, close it once nothing is open, and archive or reopen
// it. The coord command and the MCP server both call these. Each validates its input, refuses with
// the reason when the work is not in a state that allows it, records the date in the plan's
// `updated`, and changes files the way a careful person would (only the lines that change). Nothing
// is committed: agents commit planning changes themselves.
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseFrontmatter, type Metadata } from '../check/check.ts';
import { appendToSection, setFields, setSteps, yamlValue } from './headerText.ts';
import { HandoffGraph, parseHandoff, type HandoffReference } from '../handoffs/handoffs.ts';
import { agreed, ledgerStatus, ledgerStepStatuses, noDesign, stepCounts, stepSummary } from './ledger.ts';
import { normalTag, tagCounts, tagsOf } from './tags.ts';
import { compareWorkIds, firstPartId, formerIds, isWorkId, parseWorkId, partId, resolveWorkId, writtenWorkId } from './ids.ts';
import { isProjectName, projectKey, projectsOf } from './projects.ts';
import { appendRegistryEntries, RegistryFormatError, setRegistryMember, updateRegistryEntry } from '../registry/registryText.ts';
import { moveForward, registryVersion, renamedField } from '../registry/moveForward.ts';
import { workLink, workName } from './links.ts';
import { databaseName, HomeDatabase } from '../../home/database.ts';
import { coordHome } from '../../home/homePath.ts';
import { stepLimit, workStatistics } from '../reports/reports.ts';
import { isStateKind, stateKinds, stateNeedsNote, stateNoteLimit, stateOf } from './state.ts';
import { listSlates } from '../slates/slates.ts';
import type { LedgerStep, LedgerStepStatus, StateKind, WorkState } from '../types.ts';

export class WorkError extends Error {
  /** What stands in the way, one item each (the open items of a work item that cannot close). */
  readonly problems: string[];
  constructor(message: string, problems: string[] = []) { super(message); this.name = 'WorkError'; this.problems = problems; }
}

export interface WorkStatus {
  planningFolder: string; workId: string; title: string; path: string;
  /** The plan's `summary` header: a few plain sentences on what the work is, why, and where it stands. */
  summary: string | null;
  /** The plan's `tags`: the release it ships in and the areas it touches. */
  tags: string[];
  /** The projects it is in, by their planning folders' names, when its plan lists them (`projects`); without them it is in the project that keeps it. */
  projects?: string[];
  /** The parts of its work item, this one among them, in their numbers' order, when it has more than one. */
  parts?: string[];
  /** How to name it to a person so a click opens it in Coord: its name across projects (`coord#0032-2`) and its link, to write as `[name title](link)`. */
  name?: string; link?: string;
  location: 'active' | 'archive' | 'other';
  plan: string;
  designStatus: string | null; implementationStatus: string | null;
  created: string | null; updated: string | null; acceptedAt: string | null; completedAt: string | null;
  /** The ledger's path, or null before implementation starts. */
  ledger: string | null;
  steps: LedgerStep[]; progress: string | null; blocked: string | null;
  /** The state its plan declares: whose turn it is and what for; null when it declares none. */
  state: WorkState | null;
  /** What the hooks measured for the work so far. */
  statistics: { reports: number; agentMinutes: number; tokens: number | null; primaryModel: string | null };
}
export interface WorkResult extends WorkStatus {
  /** Files the operation wrote, relative to the planning folder. */
  changed: string[];
  warnings: string[];
}
/** `today` replaces the local date, `now` the time a state is set (tests). */
export interface OperationOptions { today?: string; now?: string }

/**
 * The plan header's state fields for a state set now; a null kind declares none. `slate` is the slate
 * an ask names; any other state clears the slate a plan named (`loaded`), and adds no field to a plan
 * that never named one.
 */
function stateHeader(kind: StateKind | null, note: string | null, options: OperationOptions, loaded?: Loaded, slate: string | null = null): Record<string, string | null> {
  const fields: Record<string, string | null> = kind === null ? { state: null, state_note: null, state_since: null } : { state: kind, state_note: note, state_since: options.now ?? new Date().toISOString() };
  if (slate !== null || (loaded && loaded.planMetadata.state_slate !== undefined)) fields.state_slate = slate;
  return fields;
}

const BOM = String.fromCharCode(0xfeff);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ignoredFolders = new Set(['node_modules', '__pycache__', 'dist', 'build']);

/** Today's local date as YYYY-MM-DD. */
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function dateOf(options: OperationOptions) {
  const value = options.today ?? localDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new WorkError('The date must be YYYY-MM-DD.');
  return value;
}

function oneLine(value: unknown, label: string, limit = stepLimit): string {
  if (typeof value !== 'string' || !value.trim()) throw new WorkError(`${label} must be nonempty text.`);
  const text = value.trim();
  if (/[\r\n\p{Zl}\p{Zp}]/u.test(text)) throw new WorkError(`${label} must be one line.`);
  if (text.length > limit) throw new WorkError(`${label} must be at most ${limit} characters.`);
  return text;
}
function stepTitles(values: unknown, label = 'Steps'): string[] {
  if (!Array.isArray(values)) throw new WorkError(label + ' must be a list of step titles.');
  const titles = values.map((value, index) => oneLine(value, `Step ${index + 1}`));
  const seen = new Set<string>();
  for (const title of titles) { if (seen.has(title)) throw new WorkError('Step titles must be unique: ' + title + '.'); seen.add(title); }
  return titles;
}

/** Write a file whole or not at all: a temporary file beside it, renamed over it. */
export async function writeText(file: string, text: string) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, text, { flag: 'wx' });
    await renameWithRetry(temporary, file);
  } finally { await rm(temporary, { force: true }).catch(() => undefined); }
}
async function renameWithRetry(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try { await rename(from, to); return; }
    catch (error) {
      // Windows briefly refuses to move entries that indexers or scanners have open.
      if (attempt >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await new Promise(resolve => setTimeout(resolve, 50 + attempt * 25));
    }
  }
}
const exists = (target: string) => stat(target).then(() => true, () => false);
const file = (root: string, relative: string) => path.join(root, ...relative.split('/'));

interface Entry { id: string; path: string; current_plan: string | null }
interface Loaded {
  root: string; registryText: string; entry: Entry; plan: string;
  /** Every work ID the registry has, for the parts of this one's work item. */
  registered: string[];
  planText: string; planMetadata: Metadata;
  ledgerText: string; ledgerSteps: LedgerStep[]; blocked: string | null;
}

async function planningRoot(input: string) {
  return realpath(input).catch(() => { throw new WorkError('The planning folder does not exist: ' + input); });
}
async function registryOf(root: string) {
  // A folder of the earlier registry version is moved forward first.
  await moveForward(root);
  let text: string;
  try { text = await readFile(path.join(root, 'planning.json'), 'utf8'); }
  catch { throw new WorkError('The planning folder has no readable planning.json: ' + root); }
  let registry: { schema_version?: unknown; work_items?: unknown; former_ids?: unknown };
  try { registry = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text); } catch (error) { throw new WorkError('planning.json is not valid JSON: ' + (error as Error).message); }
  if (registry?.schema_version !== registryVersion) throw new WorkError(`planning.json is not schema version ${registryVersion}; coord check says what to change.`);
  if (!Array.isArray(registry.work_items)) throw new WorkError('planning.json needs a work_items list.');
  return { text, workItems: registry.work_items as Partial<Entry>[], registry };
}
/** The registry's work IDs. */
const registeredIds = (workItems: Partial<Entry>[]) => workItems.map(item => item?.id).filter((id): id is string => typeof id === 'string');
/** The parts of a work item among the registered IDs, in their numbers' order. */
function partsAmong(registered: string[], workId: string): string[] {
  const number = parseWorkId(workId)?.number;
  return registered.filter(id => parseWorkId(id)?.number === number).sort(compareWorkIds);
}

function ledgerOf(text: string, workId: string) {
  let metadata: Metadata | null;
  try { metadata = parseFrontmatter(text, { entryLists: ['steps'] }); }
  catch (error) { throw new WorkError('The ledger header cannot be read: ' + (error as Error).message); }
  if (!metadata) throw new WorkError('The ledger has no status header; add one (PLANS.md, "Ledger status") first.');
  let status;
  try { status = ledgerStatus(metadata, workId); } catch (error) { throw new WorkError('The ledger header is invalid: ' + (error as Error).message); }
  return { steps: status.steps, blocked: status.blocked };
}

/** A work item by any of its names: its ID, its first part's with the 1 written out, or a former ID. */
async function load(input: string, name: string): Promise<Loaded> {
  if (!isWorkId(name)) throw new WorkError('Give the work item as its ID, such as work-0001 or, for a later part, work-0001-2.');
  const root = await planningRoot(input);
  const registry = await registryOf(root);
  const workId = resolveWorkId(registry.registry, name);
  const entry = workId === null ? undefined : registry.workItems.find(item => item?.id === workId);
  if (!entry || workId === null) throw new WorkError(`${name} is not registered in ${root}.`);
  if (typeof entry.path !== 'string' || !entry.path || entry.path.includes('\\') || entry.path.split('/').includes('..')) throw new WorkError(`${workId} has an invalid path in planning.json.`);
  const folder = entry.path.replace(/\/+$/, ''), plan = folder + '/plan.md';
  // The plan is written: it is the work folder's plan.md, as `coord check` requires.
  if (entry.current_plan !== plan) throw new WorkError(`${workId}'s current_plan must be ${plan}; fix planning.json first.`);
  let planText: string;
  try { planText = await readFile(file(root, plan), 'utf8'); } catch { throw new WorkError(`The plan ${plan} cannot be read.`); }
  let planMetadata: Metadata | null;
  try { planMetadata = parseFrontmatter(planText); } catch (error) { throw new WorkError(`The plan header of ${plan} cannot be read: ${(error as Error).message}`); }
  if (!planMetadata) throw new WorkError(`The plan ${plan} has no metadata header.`);
  if (planMetadata.id !== workId) throw new WorkError(`The plan ${plan} has the id ${String(planMetadata.id)}, not ${workId}.`);
  let ledgerText: string;
  try { ledgerText = await readFile(file(root, folder + '/ledger.md'), 'utf8'); } catch { throw new WorkError(`${workId} has no readable ledger.md; coord check says what to fix.`); }
  const ledger = ledgerOf(ledgerText, workId);
  return {
    root, registryText: registry.text, entry: { id: workId, path: folder, current_plan: plan }, registered: registeredIds(registry.workItems),
    plan, planText, planMetadata, ledgerText, ledgerSteps: ledger.steps, blocked: ledger.blocked,
  };
}

const text = (value: unknown) => typeof value === 'string' ? value : null;
function locationOf(relative: string): WorkStatus['location'] {
  return relative.startsWith('active/') ? 'active' : relative.startsWith('archive/') ? 'archive' : 'other';
}

/** A work item's plan statuses and dates, ledger steps and `blocked`, and a summary of its statistics. */
export async function workStatus(root: string, workId: string): Promise<WorkStatus> {
  return describe(await load(root, workId));
}
async function describe(loaded: Loaded): Promise<WorkStatus> {
  const { entry, planMetadata: plan } = loaded;
  const statistics = (await workStatistics(loaded.root, [{ id: entry.id, path: entry.path, currentPlan: loaded.plan, completed: text(plan.completed_at) }]).catch(() => ({})) as Record<string, { reports: number; agentMs: number; tokens: number | null; primaryModel: string | null }>)[entry.id];
  const projects = projectsOf(plan.projects);
  const parts = partsAmong(loaded.registered, entry.id);
  const project = path.basename(loaded.root), name = workName(project, entry.id), link = workLink(project, entry.id);
  return {
    ...name && link && { name, link },
    planningFolder: loaded.root, workId: entry.id, title: text(plan.title) ?? path.posix.basename(entry.path), summary: text(plan.summary)?.trim() || null, tags: tagsOf(plan.tags), ...projects.length && { projects }, ...parts.length > 1 && { parts }, path: entry.path, location: locationOf(entry.path),
    plan: loaded.plan,
    designStatus: text(plan.design_status), implementationStatus: text(plan.implementation_status),
    created: text(plan.created), updated: text(plan.updated), acceptedAt: text(plan.accepted_at), completedAt: text(plan.completed_at),
    ledger: entry.path + '/ledger.md',
    steps: loaded.ledgerSteps, progress: stepSummary(stepCounts(loaded.ledgerSteps)), blocked: loaded.blocked, state: stateOf(plan),
    statistics: { reports: statistics?.reports ?? 0, agentMinutes: Math.round((statistics?.agentMs ?? 0) / 60000), tokens: statistics?.tokens ?? null, primaryModel: statistics?.primaryModel ?? null },
  };
}
async function result(root: string, workId: string, changed: string[], warnings: string[] = []): Promise<WorkResult> {
  return { ...await workStatus(root, workId), changed, warnings };
}

/** Write the plan with these fields (and `updated`), after checking it still reads. */
async function writePlan(loaded: Loaded, fields: Record<string, string | null | string[]>, today: string) {
  const next = setFields(loaded.planText, { ...fields, updated: today });
  try { if (!parseFrontmatter(next)) throw new Error('the header disappeared'); }
  catch (error) { throw new WorkError(`The plan ${loaded.plan} could not be updated: ${(error as Error).message}`); }
  await writeText(file(loaded.root, loaded.plan), next);
  loaded.planText = next;
  return loaded.plan;
}
async function writeLedger(loaded: Loaded, next: string, location = loaded.entry.path) {
  ledgerOf(next, loaded.entry.id);
  await writeText(file(loaded.root, location + '/ledger.md'), next);
  return location + '/ledger.md';
}

/** The next work item's number: above every registered one and every former ID's (a number is never given twice), and no folder's. */
function nextNumber(registered: Partial<Entry>[], folders: string[], former: Iterable<string> = []) {
  let highest = 0;
  for (const id of [...registered.map(item => item?.id), ...former]) {
    const parsed = parseWorkId(id);
    if (parsed) highest = Math.max(highest, Number(parsed.number));
  }
  const taken = new Set(folders.map(name => /^([0-9]+)-/.exec(name)?.[1]).filter(Boolean).map(Number));
  let next = highest + 1;
  while (taken.has(next)) next++;
  return String(next).padStart(4, '0');
}
export function slugOf(title: string) {
  return title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || 'work';
}

/** Tags as given, written well formed, each once; refused with the ones that cannot be tags. */
function checkedTags(values: unknown): string[] {
  if (!Array.isArray(values)) throw new WorkError('Give the tags as a list, such as ["0.8.0", "search"].');
  const bad = values.filter(value => !normalTag(value));
  if (bad.length) throw new WorkError(`Not tags: ${bad.map(value => JSON.stringify(value)).join(', ')}. A tag is lowercase letters (a-z), digits, dots and hyphens, such as 0.8.0 or tag-search.`);
  return [...new Set(values.map(value => normalTag(value)!))];
}

/** How many of the project's work items carry each tag, active and archived. */
export async function projectTags(input: string): Promise<Record<string, number>> {
  const root = await planningRoot(input);
  return tagCounts((await registeredPlans(root)).map(item => tagsOf(item.metadata.tags)));
}

/** The project's registered work items with their plan headers; ones that cannot be read are left out. */
async function registeredPlans(root: string) {
  const { workItems } = await registryOf(root);
  const plans = await Promise.all(workItems.map(async item => {
    if (typeof item?.id !== 'string' || typeof item.current_plan !== 'string' || typeof item.path !== 'string') return null;
    try {
      const metadata = parseFrontmatter(await readFile(file(root, item.current_plan), 'utf8'));
      return metadata ? { id: item.id, path: item.path, metadata } : null;
    } catch { return null; }
  }));
  return plans.filter(plan => plan !== null);
}

/**
 * Add and remove a work item's tags (removing one it lacks changes nothing); the result also
 * counts the project's tags, so agents reuse them.
 */
export async function tagWork(root: string, workId: string, request: { add?: string[]; remove?: string[] }, options: OperationOptions = {}): Promise<WorkResult & { projectTags: Record<string, number> }> {
  const add = checkedTags(request.add ?? []), remove = new Set(checkedTags(request.remove ?? []));
  if (!add.length && !remove.size) throw new WorkError('Give tags to add or remove.');
  const loaded = await load(root, workId);
  const before = tagsOf(loaded.planMetadata.tags);
  const tags = [...new Set([...before, ...add])].filter(tag => !remove.has(tag));
  // Nothing to change (adding tags it has, removing ones it lacks) writes nothing.
  const changed = JSON.stringify(tags) === JSON.stringify(before) ? [] : [await writePlan(loaded, { tags }, dateOf(options))];
  return { ...await result(loaded.root, workId, changed), projectTags: await projectTags(loaded.root) };
}

/** A found work item: what a search shows of it. */
export interface FoundWork {
  workId: string; title: string; summary: string | null; tags: string[]; location: 'active' | 'archive' | 'other';
  designStatus: string | null; implementationStatus: string | null; created: string | null; updated: string | null; completedAt: string | null;
}
const folded = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * The project's work items with every given tag and every word of the query (in the id, title,
 * summary or tags, ignoring case and accents); open is active work, closed archived. Newest first.
 */
export async function searchWork(input: string, request: { query?: string; tags?: string[]; status?: 'open' | 'closed' | 'all' }): Promise<FoundWork[]> {
  const root = await planningRoot(input);
  if (request.tags !== undefined && !Array.isArray(request.tags)) throw new WorkError('Give the tags as a list, such as ["0.8.0"].');
  const wanted = (request.tags ?? []).map(tag => normalTag(tag) ?? String(tag));
  const words = folded(request.query ?? '').split(/\s+/).filter(Boolean);
  const status = request.status ?? 'all';
  const found: FoundWork[] = [];
  for (const { id, path: folder, metadata } of await registeredPlans(root)) {
    const location = locationOf(folder), tags = tagsOf(metadata.tags);
    if (status === 'open' && location !== 'active' || status === 'closed' && location !== 'archive') continue;
    if (!wanted.every(tag => tags.includes(tag))) continue;
    const title = text(metadata.title) ?? path.posix.basename(folder), summary = text(metadata.summary)?.trim() || null;
    const haystack = folded([id, title, summary ?? '', ...tags].join(' '));
    if (!words.every(word => haystack.includes(word))) continue;
    found.push({ workId: id, title, summary, tags, location, designStatus: text(metadata.design_status), implementationStatus: text(metadata.implementation_status), created: text(metadata.created), updated: text(metadata.updated), completedAt: text(metadata.completed_at) });
  }
  return found.sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? '') || b.workId.localeCompare(a.workId));
}

/**
 * The work items a plan continues, as its header writes them: each one registered, here
 * (`work-0023`) or in another project of the home (`project:work-0023`, by its planning folder's
 * name), never the work item itself, each once.
 */
function checkedHandoffs(root: string, values: unknown, workId: string | null): string[] {
  if (!Array.isArray(values)) throw new WorkError('Give the work it continues as a list, such as ["work-0023"].');
  const graph = new HandoffGraph();
  const written: string[] = [], references: HandoffReference[] = [];
  for (const value of values) {
    const item = parseHandoff(value);
    if (!item) throw new WorkError(`${JSON.stringify(value)} is not a work item: write work-0023, or project:work-0023 for another project of the home (its planning folder's name).`);
    const folder = graph.folder(root, item);
    // The ID its registry writes: a former ID leads to the part it now names.
    const id = folder ? graph.resolve(folder, item.workId) : null;
    if (!folder || !id) throw new WorkError(String(value).trim() + ' names no work item' + (item.project ? ' (is ' + item.project + ' the planning folder\'s name in the home?)' : ' in this project') + '.');
    if (id === workId && folder === root) throw new WorkError('A work item cannot continue itself.');
    // Written as the reference resolves: bare in its own project, by the folder's real name in another; each once.
    const text = folder === root ? id : path.basename(folder) + ':' + id;
    if (written.includes(text)) continue;
    written.push(text);
    references.push({ project: folder === root ? null : path.basename(folder), workId: id });
  }
  if (workId !== null && written.length) {
    graph.assume(root, workId, references);
    if (graph.inLoop(root, workId)) throw new WorkError('That would make the handoffs a loop: ' + workId + ' would continue work that continues it.');
  }
  return written;
}

/** The home's projects by their planning folders' names: the folders beside this one that have a registry. */
function homeProjects(root: string): string[] {
  const planning = path.dirname(root);
  try { return readdirSync(planning, { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && existsSync(path.join(planning, entry.name, 'planning.json'))).map(entry => entry.name).sort((a, b) => a.localeCompare(b)); }
  catch { return []; }
}

/**
 * The projects a work item is in, as its header writes them: each a project of the home, by its
 * planning folder's name as the folder spells it, each once. An empty list records none: the work
 * is then in the project that keeps it.
 */
function checkedProjects(root: string, values: unknown): string[] {
  if (!Array.isArray(values)) throw new WorkError('Give the projects as a list of their planning folders\' names, such as ["envui", "internal"].');
  const known = homeProjects(root);
  const written: string[] = [];
  for (const value of values) {
    const name = typeof value === 'string' ? value.trim() : value;
    const found = isProjectName(name) ? known.find(project => projectKey(project) === projectKey(name)) : undefined;
    if (!found) throw new WorkError(`${JSON.stringify(value)} names no project of the home: name each by its planning folder's name${known.length ? ' (' + known.join(', ') + ')' : ''}.`);
    if (!written.includes(found)) written.push(found);
  }
  return written;
}

/** The longest plan summary: a few sentences, on one header line. */
export const summaryLimit = 1000;

/**
 * The planning stage: the steps of work whose design is being decided (usually with coord grill),
 * until the user accepts the plan; agents rename them to fit the work. Work created without one has
 * no design to accept and starts on its own steps.
 */
const planningSteps = ['Understand the request', 'Settle the design', 'Write the plan', 'Accepted'];


/** A new work item's ledger: only its header, with its steps (by default the planning stage, the first under way). */
export function planningLedger(workId: string, today: string, steps: LedgerStep[] = planningSteps.map((step, index) => ({ title: step, status: index ? 'todo' : 'doing', phase: 'planning' }))) {
  return [
    '---', 'schema_version: 2', 'kind: ledger', 'work_id: ' + workId, `updated: "${today}"`, 'blocked: null', steps.length ? 'steps:' : 'steps: []',
    ...steps.flatMap(step => ['  - title: ' + JSON.stringify(step.title), '    status: ' + step.status, ...step.phase ? ['    phase: ' + step.phase] : []]),
    '---', '',
  ].join('\n');
}
/**
 * Whether the work is past planning, so new steps are implementation steps: only work whose
 * implementation is not_started, with no implementation step in its ledger, is still being planned.
 */
const implementing = (loaded: Loaded) => loaded.planMetadata.implementation_status !== 'not_started' || loaded.ledgerSteps.some(implementationStep);
/** An implementation step: neither a planning step nor a proposed one. */
const implementationStep = (step: LedgerStep) => !step.phase;

/**
 * Create and register a work item: the next unused number across active, archived and registered
 * work, `active/NNNN-slug/plan.md` with its plan header (with its summary, when given), its ledger,
 * and its planning.json entry. Without a planning stage the work has no design to accept: it is in
 * progress from the start (`design_status: none`) on the steps given, the first under way, and
 * whoever creates it is working on it. With one (`planning`), the plan is a draft being planned, its
 * ledger the planning steps, and the steps given are proposed until `work_start`. With `partOf`,
 * any part of a work item of this project, it is that work item's next part instead (`work-0034-3`
 * in `active/0034-3-slug`). With `projects`, it is in those projects of the home rather than in the
 * one that keeps it.
 */
export async function createWork(input: string, request: { title: string; slug?: string | null; summary?: string | null; steps?: string[] | null; planning?: boolean | null; continues?: string[] | null; tags?: string[] | null; partOf?: string | null; projects?: string[] | null }, options: OperationOptions = {}): Promise<WorkResult & { partOf?: string }> {
  const today = dateOf(options);
  const title = oneLine(request.title, 'The title');
  if (request.planning != null && typeof request.planning !== 'boolean') throw new WorkError('planning is true (the work has a design to settle and accept) or false.');
  const planning = request.planning === true;
  const given = request.steps == null ? [] : stepTitles(request.steps);
  const taken = planning ? given.filter(step => planningSteps.includes(step)) : [];
  if (taken.length) throw new WorkError('The planning stage already has these steps: ' + taken.join(', ') + '. Give new titles.');
  const steps: LedgerStep[] = planning
    ? [...planningSteps.map((step, index) => ({ title: step, status: index ? 'todo' as const : 'doing' as const, phase: 'planning' as const })), ...given.map(step => ({ title: step, status: 'todo' as const, phase: 'proposed' as const }))]
    : given.map((step, index) => ({ title: step, status: index ? 'todo' as const : 'doing' as const }));
  const summary = request.summary == null || String(request.summary).trim() === '' ? null : oneLine(request.summary, 'The summary', summaryLimit);
  const root = await planningRoot(input);
  const registry = await registryOf(root);
  const continues = request.continues?.length ? checkedHandoffs(root, request.continues, null) : [];
  const tags = request.tags?.length ? checkedTags(request.tags) : [];
  const projects = request.projects?.length ? checkedProjects(root, request.projects) : [];
  // The work item it is a part of, named by any of its parts.
  let whole: string | null = null;
  if (request.partOf != null && String(request.partOf).trim() !== '') {
    const given = String(request.partOf).trim();
    if (!isWorkId(given)) throw new WorkError(`${JSON.stringify(request.partOf)} is not a work item of this project: write work-0034 (a part is always in its work item's project).`);
    whole = firstPartId((await load(root, given)).entry.id);
  }
  const slug = request.slug ? request.slug : slugOf(title);
  if (!slugPattern.test(slug) || slug.length > 80) throw new WorkError('The slug must be lowercase letters and digits joined by hyphens.');
  const folders = (await Promise.all(['active', 'archive'].map(location => readdir(path.join(root, location)).catch(() => [] as string[])))).flat();
  const number = whole ? parseWorkId(whole)!.number : nextNumber(registry.workItems, folders, formerIds(registry.registry.former_ids).keys());
  const part = whole ? nextPart([...registeredIds(registry.workItems), ...formerIds(registry.registry.former_ids).values()], number) : 1;
  const workId = partId(number, part), location = `active/${number}-${part === 1 ? '' : part + '-'}${slug}`, plan = location + '/plan.md';
  if (await exists(file(root, location))) throw new WorkError(location + ' already exists.');
  let registryText: string;
  try { registryText = appendRegistryEntries(registry.text, 'work_items', [{ id: workId, path: location, current_plan: plan }]); }
  catch (error) { if (error instanceof RegistryFormatError) throw new WorkError(error.message); throw error; }
  const planText = ['---', 'schema_version: 2', 'kind: plan', 'id: ' + workId, 'title: ' + JSON.stringify(title), ...summary ? ['summary: ' + JSON.stringify(summary)] : [],
    `created: "${today}"`, `updated: "${today}"`, 'design_status: ' + (planning ? 'draft' : noDesign), 'implementation_status: ' + (planning ? 'not_started' : 'in_progress'), 'accepted_at: null', 'completed_at: null', 'supersedes: []', 'superseded_by: null', ...continues.length ? ['continues: ' + yamlValue('continues', continues)] : [], ...tags.length ? ['tags: ' + yamlValue('tags', tags)] : [], ...projects.length ? ['projects: ' + yamlValue('projects', projects)] : [],
    ...Object.entries(stateHeader(planning ? 'planning' : 'working', null, options)).map(([field, value]) => field + ': ' + yamlValue(field, value)), '---', '', '# ' + title, ''].join('\n');
  await mkdir(file(root, location), { recursive: true });
  try {
    await writeFile(file(root, plan), planText, { flag: 'wx' });
    await writeFile(file(root, location + '/ledger.md'), planningLedger(workId, today, steps), { flag: 'wx' });
    if (await readFile(path.join(root, 'planning.json'), 'utf8') !== registry.text) throw new WorkError('planning.json changed meanwhile; nothing was created. Try again.');
    await writeText(path.join(root, 'planning.json'), registryText);
  } catch (error) {
    await rm(file(root, location), { recursive: true, force: true });
    throw error;
  }
  const changed = [plan, location + '/ledger.md', 'planning.json'];
  return whole ? { ...await result(root, workId, changed), partOf: whole } : result(root, workId, changed);
}

/** A work item's next part number: one above the highest among these IDs (the registered ones and those former IDs lead to, so none is given twice). */
const nextPart = (registered: string[], number: string) => 1 + Math.max(1, ...registered.map(id => parseWorkId(id)).filter(parsed => parsed?.number === number).map(parsed => parsed!.part));

/** Accept the design: `design_status: accepted`, `accepted_at` today, and every planning step done. */
export async function acceptWork(root: string, workId: string, options: OperationOptions = {}): Promise<WorkResult> {
  const today = dateOf(options);
  const loaded = await load(root, workId);
  const design = loaded.planMetadata.design_status;
  if (design === 'accepted') return result(loaded.root, workId, [], [`The design was already accepted${loaded.planMetadata.accepted_at ? ' on ' + String(loaded.planMetadata.accepted_at) : ''}.`]);
  if (design === noDesign) throw new WorkError(`${loaded.entry.id} has no planning stage, so no design to accept: it is under way on its steps and closes as complete once they are done.`);
  if (design !== 'draft') throw new WorkError(`The design is ${String(design)}; only a draft can be accepted.`);
  // Accepted, not started: no one is on it until someone starts it or says whose turn it is.
  const changed = [await writePlan(loaded, { design_status: 'accepted', accepted_at: today, ...declaredState(loaded) }, today)];
  if (loaded.ledgerSteps.some(step => step.phase === 'planning' && step.status !== 'done')) {
    const steps = loaded.ledgerSteps.map(step => step.phase === 'planning' ? { ...step, status: 'done' as const } : step);
    changed.push(await writeLedger(loaded, setFields(setSteps(loaded.ledgerText, steps), { updated: today })));
  }
  return result(loaded.root, workId, changed);
}

/** The ledger with these todo steps after its steps. */
const withSteps = (loaded: Loaded, titles: string[], today: string) =>
  setFields(setSteps(loaded.ledgerText, [...loaded.ledgerSteps, ...titles.map(title => ({ title, status: 'todo' as const }))]), { updated: today });

/**
 * Start implementation: `implementation_status: in_progress` and the given steps after the ledger's
 * planning steps, in place of the proposed ones; without steps, the proposed steps become them.
 */
export async function startWork(root: string, workId: string, request: { steps?: string[] }, options: OperationOptions = {}): Promise<WorkResult> {
  const today = dateOf(options);
  const loaded = await load(root, workId);
  if (loaded.planMetadata.design_status === noDesign) throw new WorkError(`${loaded.entry.id} has no planning stage: it is under way from its creation. Add steps with step add instead.`);
  const proposed = loaded.ledgerSteps.filter(step => step.phase === 'proposed').map(step => step.title);
  const titles = request.steps === undefined ? proposed : stepTitles(request.steps);
  if (!titles.length) throw new WorkError('Give the agreed steps: implementation starts with at least one.');
  if (loaded.planMetadata.design_status !== 'accepted') throw new WorkError(`The design is ${String(loaded.planMetadata.design_status)}; accept it before implementation starts.`);
  if (loaded.planMetadata.implementation_status === 'complete') throw new WorkError('The implementation is already complete; reopen the work instead.');
  // Started once already: the ledger has its implementation steps.
  if (loaded.ledgerSteps.some(implementationStep)) {
    throw new WorkError('The implementation has started already; add steps with step add instead.');
  }
  const kept = { ...loaded, ledgerSteps: loaded.ledgerSteps.filter(step => step.phase !== 'proposed') };
  const taken = titles.filter(title => kept.ledgerSteps.some(step => step.title === title));
  if (taken.length) throw new WorkError('The ledger already has these steps: ' + taken.join(', ') + '. Give new titles.');
  if (locationOf(loaded.entry.path) === 'archive') throw new WorkError('The work is archived; reopen it instead.');
  // Working, it is not blocked: the ledger's blocker goes, as with any state but blocked.
  const ledger = await writeLedger(loaded, setFields(withSteps(kept, titles, today), { blocked: null }));
  const plan = await writePlan(loaded, { implementation_status: 'in_progress', ...stateHeader('working', null, options, loaded) }, today);
  return result(loaded.root, workId, [ledger, plan]);
}

/** Change the ledger's steps (and fields), and record the date. */
async function changeLedger(root: string, workId: string, options: OperationOptions, change: (steps: LedgerStep[], loaded: Loaded) => { steps?: LedgerStep[]; fields?: Record<string, string | null> }) {
  const today = dateOf(options);
  const loaded = await load(root, workId);
  const { steps, fields } = change(loaded.ledgerSteps.map(step => ({ ...step })), loaded);
  let next = loaded.ledgerText;
  if (steps) next = setSteps(next, steps);
  next = setFields(next, { ...fields, updated: today });
  const ledger = await writeLedger(loaded, next);
  const plan = await writePlan(loaded, {}, today);
  return result(loaded.root, workId, [ledger, plan]);
}
function find(steps: LedgerStep[], title: unknown) {
  const wanted = oneLine(title, 'The step');
  const index = steps.findIndex(step => step.title === wanted);
  if (index < 0) throw new WorkError(`The ledger has no step "${wanted}". Its steps: ${steps.map(step => '"' + step.title + '"').join(', ') || 'none'}.`);
  return index;
}

/**
 * Add steps, as todo: before implementation starts, planning steps after the other planning steps;
 * from then on, implementation steps at the end of the list.
 */
export async function addSteps(root: string, workId: string, titles: string[], options: OperationOptions = {}) {
  const added = stepTitles(titles);
  if (!added.length) throw new WorkError('Give at least one step to add.');
  return changeLedger(root, workId, options, (steps, loaded) => {
    const taken = added.filter(title => steps.some(step => step.title === title));
    if (taken.length) throw new WorkError('The ledger already has these steps: ' + taken.join(', ') + '.');
    if (implementing(loaded)) return { steps: [...steps, ...added.map(title => ({ title, status: 'todo' as const }))] };
    const after = steps.findLastIndex(step => step.phase === 'planning') + 1;
    return { steps: [...steps.slice(0, after), ...added.map(title => ({ title, status: 'todo' as const, phase: 'planning' as const })), ...steps.slice(after)] };
  });
}

/**
 * Propose the plan's implementation steps while it is designed: they replace the proposed steps,
 * after the planning steps, and `work_start` without steps adopts them. An empty list removes them.
 */
export async function proposeSteps(root: string, workId: string, titles: string[], options: OperationOptions = {}) {
  const proposed = stepTitles(titles);
  return changeLedger(root, workId, options, (steps, loaded) => {
    if (implementing(loaded)) throw new WorkError('The implementation has started; add steps with step add instead.');
    if (locationOf(loaded.entry.path) !== 'active') throw new WorkError(`${workId} is not active work (${loaded.entry.path}).`);
    const kept = steps.filter(step => step.phase !== 'proposed');
    const taken = proposed.filter(title => kept.some(step => step.title === title));
    if (taken.length) throw new WorkError('The ledger already has these steps: ' + taken.join(', ') + '. Give new titles.');
    return { steps: [...kept, ...proposed.map(title => ({ title, status: 'todo' as const, phase: 'proposed' as const }))] };
  });
}

/** Set a step's status: todo, doing or done. */
export async function setStepStatus(root: string, workId: string, title: string, status: LedgerStepStatus, options: OperationOptions = {}) {
  if (!ledgerStepStatuses.includes(status)) throw new WorkError('A step status is todo, doing or done.');
  return changeLedger(root, workId, options, steps => {
    const index = find(steps, title);
    if (steps[index].phase === 'proposed') throw new WorkError(`"${steps[index].title}" is only proposed: work_start makes the proposed steps agreed ones; once the work has started, remove it with step remove.`);
    steps[index].status = status;
    return { steps };
  });
}

/** Rename a step, keeping its place and status. */
export async function renameStep(root: string, workId: string, title: string, to: string, options: OperationOptions = {}) {
  const renamed = oneLine(to, 'The new title');
  return changeLedger(root, workId, options, steps => {
    const index = find(steps, title);
    if (steps.some((step, other) => other !== index && step.title === renamed)) throw new WorkError(`The ledger already has a step "${renamed}".`);
    steps[index].title = renamed;
    return { steps };
  });
}

/** Remove a step that was transferred or dropped. */
export async function removeStep(root: string, workId: string, title: string, options: OperationOptions = {}) {
  return changeLedger(root, workId, options, steps => {
    steps.splice(find(steps, title), 1);
    return { steps };
  });
}

/** Set `blocked` to a reason, or clear it with null. */
/**
 * Record the work a plan continues (its header's `continues`): the handoff from earlier work, such as
 * follow-ups moved off work that closed, or a next phase. An empty list records none.
 */
export async function setContinues(input: string, workId: string, continues: string[], options: OperationOptions = {}) {
  const loaded = await load(input, workId);
  const written = checkedHandoffs(loaded.root, continues, loaded.entry.id);
  const changed = [await writePlan(loaded, { continues: written }, dateOf(options))];
  return { ...await result(loaded.root, workId, changed), continues: written };
}

/**
 * Make a work item a part of another: it becomes that work item's next part (`work-0050` joining
 * `work-0046` as `work-0046-4`), and its old ID a former one, which still names it and whose number
 * is never given again. Only a work item of one part joins another; its plan, ledger and folder stay
 * where they are, and the home database's rows about it take the new ID.
 */
export async function joinWork(input: string, name: string, into: string, options: OperationOptions = {}) {
  const today = dateOf(options);
  const loaded = await load(input, name);
  const whole = await joinTarget(loaded, into);
  const old = loaded.entry.id, number = parseWorkId(whole)!.number;
  const registry = await registryOf(loaded.root);
  const former = formerIds(registry.registry.former_ids);
  const workId = partId(number, nextPart([...loaded.registered, ...former.values()], number));
  let registryText: string;
  try {
    registryText = updateRegistryEntry(registry.text, 'work_items', old, { id: workId });
    // Its old ID leads to it, and so does every ID that led to the old one.
    registryText = setRegistryMember(registryText, 'former_ids', { ...Object.fromEntries([...former].map(([from, to]) => [from, to === old ? workId : to])), [old]: workId }, ['work_items']);
  } catch (error) { if (error instanceof RegistryFormatError) throw new WorkError(error.message); throw error; }
  const ledger = loaded.entry.path + '/ledger.md';
  if (await readFile(path.join(loaded.root, 'planning.json'), 'utf8') !== registry.text || registry.text !== loaded.registryText) throw new WorkError('planning.json changed meanwhile; nothing was changed. Try again.');
  await writeText(file(loaded.root, loaded.plan), setFields(renamedField(loaded.planText, 'id', old, workId), { updated: today }));
  await writeText(file(loaded.root, ledger), renamedField(loaded.ledgerText, 'work_id', old, workId));
  await writeText(path.join(loaded.root, 'planning.json'), registryText);
  // What the home recorded about it follows it; a home that cannot be opened keeps its rows under the former ID.
  const home = coordHome();
  if (existsSync(path.join(home, databaseName))) {
    try {
      const database = HomeDatabase.open(home);
      try { const project = database.projectByFolder(loaded.root); if (project) database.renameWork(project.id, [[old, workId]]); } finally { database.close(); }
    } catch { /* Its statistics stay under the former ID. */ }
  }
  return { ...await result(loaded.root, workId, [loaded.plan, ledger, 'planning.json']), partOf: whole, formerly: old };
}

/** The work item a work item may join as its next part (by its first part's ID), or refused with why it cannot. */
async function joinTarget(loaded: Loaded, into: unknown) {
  if (!isWorkId(into)) throw new WorkError(`${JSON.stringify(into)} is not a work item of this project: write work-0034 (a part is always in its work item's project).`);
  const whole = firstPartId((await load(loaded.root, into)).entry.id)!;
  const old = loaded.entry.id;
  if (parseWorkId(old)!.number === parseWorkId(whole)!.number) throw new WorkError(`${old} is a part of ${whole} already.`);
  if (partsAmong(loaded.registered, old).length > 1) throw new WorkError(`${old} is one of several parts: only a work item of one part joins another.`);
  return whole;
}

/**
 * Set the projects a work item is in (its header's `projects`), replacing what was recorded. An
 * empty list records none: the work is then in the project that keeps it.
 */
export async function setProjects(input: string, workId: string, projects: string[], options: OperationOptions = {}) {
  const loaded = await load(input, workId);
  const written = checkedProjects(loaded.root, projects);
  // A plan that never listed projects stays without the field when none are given.
  const changed = !written.length && loaded.planMetadata.projects === undefined ? [] : [await writePlan(loaded, { projects: written }, dateOf(options))];
  return { ...await result(loaded.root, workId, changed), projects: written };
}

/**
 * Declare whose turn the work is (the plan's `state`, `state_note` and `state_since`), or none with
 * a null kind. Blocked keeps the ledger's `blocked` as its reason, which every other state clears.
 * Your turn may name the slate the user is to look at or decide on (`state_slate`, the name of one of
 * the work item's slates); the next state clears it.
 */
export async function setState(root: string, workId: string, request: { kind: string | null; note?: string | null; slate?: string | null }, options: OperationOptions = {}): Promise<WorkResult> {
  const today = dateOf(options);
  const kind = request.kind;
  if (kind !== null && !isStateKind(kind)) throw new WorkError('The state is one of ' + stateKinds.join(', ') + '.');
  const note = request.note == null || String(request.note).trim() === '' ? null : oneLine(request.note, 'The note', stateNoteLimit);
  if (kind !== null && stateNeedsNote.has(kind) && !note) throw new WorkError(`Say what for: ${kind === 'your_turn' ? 'what the user is to do, such as "Merge owner/repo#12"' : kind === 'waiting' ? 'what the work waits on, such as "CI on owner/repo#12"' : 'why it is blocked'}.`);
  const slate = request.slate == null || String(request.slate).trim() === '' ? null : String(request.slate).trim();
  if (slate !== null && kind !== 'your_turn') throw new WorkError('A slate goes with your_turn only: the slate the user is to look at or decide on.');
  const loaded = await load(root, workId);
  if (locationOf(loaded.entry.path) !== 'active') throw new WorkError(`${workId} is not in active/ (${loaded.entry.path}): closed work keeps how it ended.`);
  if (slate !== null) {
    const slates = await listSlates(file(loaded.root, loaded.entry.path));
    if (!slates.some(each => each.name === slate)) throw new WorkError(`${workId} has no slate ${JSON.stringify(slate)}: ${slates.length ? 'its slates are ' + slates.map(each => each.name).join(', ') : 'it has none'}. Name a folder of its slates/ folder.`);
  }
  const changed: string[] = [];
  const blocked = kind === 'blocked' ? note : null;
  if (blocked !== loaded.blocked) changed.push(await writeLedger(loaded, setFields(loaded.ledgerText, { blocked, updated: today })));
  changed.push(await writePlan(loaded, stateHeader(kind as StateKind | null, note, options, loaded, slate), today));
  return result(loaded.root, workId, changed);
}

/**
 * Change a work item's tags, the work it continues, the work item it is a part of and the projects it
 * is in, each only when given. Every change is checked before any is written, so a refused one leaves
 * the work as it was.
 */
export async function updateWork(root: string, workId: string, request: { addTags?: string[]; removeTags?: string[]; continues?: string[]; partOf?: string; projects?: string[] }, options: OperationOptions = {}): Promise<WorkResult & { projectTags?: Record<string, number>; continues?: string[]; projects?: string[]; partOf?: string; formerly?: string }> {
  const { addTags, removeTags, continues, partOf, projects } = request;
  if (addTags === undefined && removeTags === undefined && continues === undefined && partOf === undefined && projects === undefined) throw new WorkError('Give what changes: tags to add or remove, the work it continues, the work item it is a part of, or the projects it is in.');
  const today = dateOf(options);
  const loaded = await load(root, workId);
  const tagged = addTags !== undefined || removeTags !== undefined;
  const add = checkedTags(addTags ?? []), remove = new Set(checkedTags(removeTags ?? []));
  if (tagged && !add.length && !remove.size) throw new WorkError('Give tags to add or remove.');
  const handoffs = continues === undefined ? undefined : checkedHandoffs(loaded.root, continues, loaded.entry.id);
  const inProjects = projects === undefined ? undefined : checkedProjects(loaded.root, projects);
  if (partOf !== undefined) await joinTarget(loaded, partOf);
  // Everything passed: the plan's header changes at once, then the work joins its work item.
  const fields: Record<string, string[]> = {};
  if (tagged) {
    const before = tagsOf(loaded.planMetadata.tags);
    const tags = [...new Set([...before, ...add])].filter(tag => !remove.has(tag));
    // Adding tags it has and removing ones it lacks changes nothing.
    if (JSON.stringify(tags) !== JSON.stringify(before)) fields.tags = tags;
  }
  if (handoffs) fields.continues = handoffs;
  // A plan that never listed projects stays without the field when none are given.
  if (inProjects && (inProjects.length || loaded.planMetadata.projects !== undefined)) fields.projects = inProjects;
  const changed = Object.keys(fields).length ? [await writePlan(loaded, fields, today)] : [];
  const extra = { ...handoffs && { continues: handoffs }, ...inProjects && { projects: inProjects }, ...tagged && { projectTags: await projectTags(loaded.root) } };
  // Last: it changes the work's ID, which the answer then carries.
  if (partOf !== undefined) {
    const joined = await joinWork(loaded.root, loaded.entry.id, partOf, options);
    return { ...joined, ...extra, changed: [...new Set([...changed, ...joined.changed])] };
  }
  return { ...await result(loaded.root, loaded.entry.id, changed), ...extra };
}

/** What keeps a work item open: agreed steps not done, and `blocked`; proposed steps only preview. */
function openItems(loaded: Loaded) {
  return [
    ...agreed(loaded.ledgerSteps).filter(step => step.status !== 'done').map(step => `Step "${step.title}" is ${step.status}.`),
    ...loaded.blocked ? ['Blocked: ' + loaded.blocked] : [],
  ];
}

// ---- Moves --------------------------------------------------------------------------------------

/** Move a work folder between active/ and archive/, updating planning.json and the links that cross the move. */
async function move(loaded: Loaded, to: 'active' | 'archive') {
  const from = loaded.entry.path;
  const parts = from.split('/');
  if (parts.length !== 2 || !['active', 'archive'].includes(parts[0])) throw new WorkError(`${from} is not directly in active/ or archive/; move it by hand.`);
  const target = to + '/' + parts[1];
  if (await exists(file(loaded.root, target))) throw new WorkError(target + ' already exists.');
  const plan = loaded.plan.startsWith(from + '/') ? target + loaded.plan.slice(from.length) : loaded.plan;
  let registryText: string;
  try { registryText = updateRegistryEntry(loaded.registryText, 'work_items', loaded.entry.id, { path: target, current_plan: plan }); }
  catch (error) { if (error instanceof RegistryFormatError) throw new WorkError(error.message); throw error; }
  if (await readFile(path.join(loaded.root, 'planning.json'), 'utf8') !== loaded.registryText) throw new WorkError('planning.json changed meanwhile; nothing was moved. Try again.');
  await mkdir(path.join(loaded.root, to), { recursive: true });
  await renameWithRetry(file(loaded.root, from), file(loaded.root, target));
  try { await writeText(path.join(loaded.root, 'planning.json'), registryText); }
  catch (error) { await renameWithRetry(file(loaded.root, target), file(loaded.root, from)).catch(() => undefined); throw error; }
  loaded.entry.path = target; loaded.plan = plan; loaded.registryText = registryText;
  const repaired = await repairLinks(loaded.root, from, target);
  // The repair may have changed the plan and the ledger: later changes start from what is there now.
  loaded.planText = await readFile(file(loaded.root, plan), 'utf8');
  loaded.ledgerText = await readFile(file(loaded.root, target + '/ledger.md'), 'utf8');
  return ['planning.json', ...repaired];
}

async function markdownFiles(root: string, relative = ''): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true }).catch(() => [])) {
    if (entry.name.startsWith('.') || ignoredFolders.has(entry.name) || entry.isSymbolicLink()) continue;
    const child = relative ? relative + '/' + entry.name : entry.name;
    if (entry.isDirectory()) found.push(...await markdownFiles(root, child));
    else if (entry.isFile() && /\.md$/i.test(entry.name)) found.push(child);
  }
  return found;
}

/** A link target rewritten for its file's move and the moved folder's, or null when it still works. */
function relinked(target: string, fileNow: string, fileBefore: string, from: string, to: string): string | null {
  const angle = target.startsWith('<') && target.endsWith('>');
  const raw = angle ? target.slice(1, -1) : target;
  const cut = raw.search(/[?#]/);
  const address = cut < 0 ? raw : raw.slice(0, cut), suffix = cut < 0 ? '' : raw.slice(cut);
  if (!address || address.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(address)) return null;
  let decoded: string;
  try { decoded = decodeURI(address); } catch { decoded = address; }
  const before = path.posix.normalize(path.posix.join(path.posix.dirname(fileBefore), decoded));
  if (before === '..' || before.startsWith('../')) return null;
  const now = before === from || before.startsWith(from + '/') ? to + before.slice(from.length) : before;
  if (path.posix.normalize(path.posix.join(path.posix.dirname(fileNow), decoded)) === now) return null;
  let relative = path.posix.relative(path.posix.dirname(fileNow), now) || path.posix.basename(now);
  if (!angle && (address.includes('%20') || /\s/.test(relative))) relative = relative.replace(/ /g, '%20');
  return angle ? '<' + relative + suffix + '>' : relative + suffix;
}

/**
 * Repair the relative Markdown links in the planning folder after `from` moved to `to`: links from
 * elsewhere into the moved folder, and links from the moved folder out of it. Returns the files changed.
 */
export async function repairLinks(root: string, from: string, to: string): Promise<string[]> {
  const changed: string[] = [];
  for (const relative of await markdownFiles(root)) {
    const before = relative === to || relative.startsWith(to + '/') ? from + relative.slice(to.length) : relative;
    const original = await readFile(file(root, relative), 'utf8');
    let fence: string | null = null;
    const lines = original.split('\n').map(line => {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker && (fence === null || marker[0] === fence[0] && marker.length >= fence.length)) { fence = fence === null ? marker : null; return line; }
      if (fence !== null) return line;
      const swap = (whole: string, lead: string, target: string) => { const next = relinked(target, relative, before, from, to); return next === null ? whole : lead + next; };
      return line
        .replace(/^( {0,3}\[[^\]]+\]:[ \t]*)(<[^>]*>|[^\s]+)/, swap)
        .replace(/(\]\()(<[^>]*>|[^)\s]+)/g, swap);
    });
    const next = lines.join('\n');
    if (next !== original) { await writeText(file(root, relative), next); changed.push(relative); }
  }
  return changed;
}

/** Why work is archived without completing it: replaced by other work, or dropped for a reason. */
export interface ArchiveRequest { disposition?: 'superseded' | 'abandoned' | null; supersededBy?: string | null; reason?: string | null }

/**
 * Archive the work: move its folder from active/ to archive/. Work that is not complete needs a
 * disposition: `superseded` by another registered work item (naming it implies superseded), or
 * `abandoned` with the reason. It becomes the plan's design_status (and superseded_by), and the
 * reason goes into the plan's Outcome, so archiving never hides open work. A reason
 * comes only with a disposition, so it is never dropped.
 */
export async function archiveWork(root: string, workId: string, request: ArchiveRequest = {}, options: OperationOptions = {}): Promise<WorkResult> {
  const today = dateOf(options);
  const { supersededBy = null } = request;
  const disposition = request.disposition ?? (supersededBy ? 'superseded' : null);
  if (disposition !== null && disposition !== 'superseded' && disposition !== 'abandoned') throw new WorkError('The disposition is superseded or abandoned.');
  const reason = request.reason ? oneLine(request.reason, 'The reason', 1000) : null;
  if (reason && !disposition) throw new WorkError('A reason is recorded only with a disposition: archive the work as superseded or abandoned, or leave the reason out.');
  const loaded = await load(root, workId);
  if (locationOf(loaded.entry.path) !== 'active') throw new WorkError(`${workId} is not in active/ (${loaded.entry.path}).`);
  const complete = loaded.planMetadata.implementation_status === 'complete' && !openItems(loaded).length;
  if (!disposition && !complete) throw new WorkError(`${workId} is not complete: archive it as superseded (by the work that replaces it) or abandoned (with the reason), or close it once its items are done.`, openItems(loaded));
  // The work that supersedes it, as the registry writes it.
  let by: string | null = null;
  if (disposition === 'superseded') {
    if (!isWorkId(supersededBy) || writtenWorkId(supersededBy) === loaded.entry.id) throw new WorkError('Name the work item that supersedes it, such as work-0012.');
    by = resolveWorkId((await registryOf(loaded.root)).registry, supersededBy);
    if (!by) throw new WorkError(`${supersededBy} is not registered in ${loaded.root}.`);
    if (by === loaded.entry.id) throw new WorkError('Name the work item that supersedes it, such as work-0012.');
  } else if (supersededBy) throw new WorkError('Only superseded work names the work that supersedes it.');
  if (disposition === 'abandoned' && !reason) throw new WorkError('Give the reason the work is abandoned.');
  const moved = await move(loaded, 'archive');
  const changed = [...moved];
  if (disposition) {
    const note = `archived as ${disposition}${by ? ' by ' + by : ''}${reason ? ': ' + reason.replace(/\.$/, '') : ''}.`;
    loaded.planText = appendToSection(loaded.planText, `- ${today}: ${note[0].toUpperCase() + note.slice(1)}`, '## Outcome');
  }
  changed.push(await writePlan(loaded, { ...disposition ? { design_status: disposition, ...by && { superseded_by: by } } : {}, ...declaredState(loaded) }, today));
  return result(loaded.root, workId, [...new Set(changed)]);
}

/**
 * Close the work: refused, with the list of open items, unless its design is accepted or it has
 * none (no planning stage), its ledger has steps, every one done, and nothing is blocked; then
 * `implementation_status: complete`, `completed_at` today, and the folder is archived.
 */
export async function closeWork(root: string, workId: string, options: OperationOptions = {}): Promise<WorkResult> {
  const today = dateOf(options);
  const loaded = await load(root, workId);
  const design = loaded.planMetadata.design_status;
  if (design !== 'accepted' && design !== noDesign) throw new WorkError(`The design is ${String(design)}; only accepted work, or work with no planning stage, is closed as complete. Close it as abandoned or superseded instead.`);
  if (locationOf(loaded.entry.path) !== 'active') throw new WorkError(`${workId} is not in active/ (${loaded.entry.path}).`);
  if (!loaded.ledgerSteps.some(implementationStep)) throw new WorkError(design === noDesign ? `${workId}'s ledger has no steps: add the steps that were done (step add) and finish them before closing.` : `${workId}'s ledger has no implementation steps: start it with the agreed steps and finish them before closing.`);
  const open = openItems(loaded);
  if (open.length) throw new WorkError(`${workId} cannot close while items are open. Finish them, or remove a dropped one with step remove.`, open);
  const moved = await move(loaded, 'archive');
  return result(loaded.root, workId, [...moved, await writePlan(loaded, { implementation_status: 'complete', completed_at: today, ...declaredState(loaded) }, today)]);
}

/** Closed work keeps how it ended: the state it declared, if any, goes. */
function declaredState(loaded: Loaded): Record<string, null> {
  return stateOf(loaded.planMetadata) || 'state' in loaded.planMetadata ? { state: null, state_note: null, state_since: null, ...'state_slate' in loaded.planMetadata && { state_slate: null } } : {};
}

/**
 * Close the work with its outcome: complete (every step done, nothing blocked), abandoned with the
 * reason, or superseded by the work that replaces it.
 */
export async function finishWork(root: string, workId: string, request: { outcome?: 'complete' | 'abandoned' | 'superseded' | null; supersededBy?: string | null; reason?: string | null } = {}, options: OperationOptions = {}): Promise<WorkResult> {
  const outcome = request.outcome ?? (request.supersededBy ? 'superseded' : 'complete');
  if (outcome === 'complete') {
    if (request.supersededBy || request.reason) throw new WorkError('Work closed as complete has no reason or replacement; close it as abandoned or superseded instead.');
    return closeWork(root, workId, options);
  }
  if (outcome !== 'abandoned' && outcome !== 'superseded') throw new WorkError('The outcome is complete, abandoned or superseded.');
  return archiveWork(root, workId, { disposition: outcome, supersededBy: request.supersededBy ?? null, reason: request.reason ?? null }, options);
}

/** Reopen archived work: move it back to active/, set it in progress and add the given todo steps. */
export async function reopenWork(root: string, workId: string, request: { steps: string[] }, options: OperationOptions = {}): Promise<WorkResult> {
  const today = dateOf(options);
  const titles = stepTitles(request.steps);
  if (!titles.length) throw new WorkError('Give the steps that reopen the work.');
  const loaded = await load(root, workId);
  if (locationOf(loaded.entry.path) !== 'archive') throw new WorkError(`${workId} is not archived (${loaded.entry.path}).`);
  // Superseded or abandoned work that had been accepted is accepted again once reopened. Such work
  // that was under way (in progress or partial) but never accepted had no planning stage, and again
  // has none: a draft never starts (work_start needs an accepted design), so its implementation
  // status stays not_started (or unknown, in older plans).
  const design = loaded.planMetadata.design_status, disposed = design === 'superseded' || design === 'abandoned';
  const begun = loaded.planMetadata.implementation_status === 'in_progress' || loaded.planMetadata.implementation_status === 'partial';
  const undesigned = disposed && !loaded.planMetadata.accepted_at && begun;
  if (design !== 'accepted' && design !== noDesign && !(disposed && loaded.planMetadata.accepted_at) && !undesigned) throw new WorkError(`The design is ${String(design)}; accept it before reopening its implementation.`);
  const taken = titles.filter(title => loaded.ledgerSteps.some(step => step.title === title));
  if (taken.length) throw new WorkError('The ledger already has these steps: ' + taken.join(', ') + '. Give new titles.');
  const changed = await move(loaded, 'active');
  changed.push(await writeLedger(loaded, setFields(withSteps(loaded, titles, today), { blocked: null })));
  changed.push(await writePlan(loaded, { implementation_status: 'in_progress', completed_at: null, ...disposed && { design_status: undesigned ? noDesign : 'accepted', superseded_by: null }, ...stateHeader('working', null, options, loaded) }, today));
  return result(loaded.root, workId, changed);
}
