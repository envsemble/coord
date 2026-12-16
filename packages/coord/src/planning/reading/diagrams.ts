// A work item's diagrams: every `.puml` file in its folder (outside hidden and build folders, as the
// planning index lists them), described with their roles, families and problems, and prepared for
// the viewer. A diagram is identified by its path in the work folder. Plans link diagrams with
// ordinary Markdown links (see diagramLinks.ts).
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import coord, { type DiagramFile, type DiagramProblem, type DiagramSummary, type ViewerPayload } from '@envsemble/coord-diagrams';
import { PlanningError, readDocument, resolveDocument } from './planningIndex.ts';
import { describeProvenance, type CaptureSource, type Provenance } from './provenance.ts';
import { samePath, workRelative } from '../../platform/paths.ts';
import type { Document, PlanningIndex as LoadedIndex } from '../types.ts';

type IndexedWork = { id: string; path?: string; title?: string };
type PlanningIndex = { work: IndexedWork[]; documents: Pick<Document, 'path' | 'workId' | 'category'>[] } & Partial<Pick<LoadedIndex, 'caseSensitivePaths' | 'normalizationInsensitivePaths'>>;

export interface DiagramEntry {
  /** Its path in the work folder, which identifies it. */
  path: string;
  title: string;
  kind: DiagramSummary['kind'];
  role: DiagramSummary['role'];
  profile: string | null;
  /** What it is compared with: a proposal's baseline, or the earlier capture a capture compares with. */
  baseline: string | null;
  /** The diagram its family is laid out around; the members of one family switch in place. Null for a diagram alone. */
  family: string | null;
  /** The class diagram a scenario exemplifies. */
  scenarioOf: string | null;
  capturedAt: string | null;
  coverage: string | null;
  /**
   * What it was captured from, the same for every capture of one model and the proposals over them:
   * its profile, and the capture's kind and identity (`database postgres envsemble`). Null where no
   * capture with an identity leads to it.
   */
  source: string | null;
  provenance: Provenance;
  /** Its problems, each at a line and column. A diagram with errors cannot be drawn. */
  problems: DiagramProblem[];
  valid: boolean;
  /** A digest of the file, which changes whenever it does. */
  revision: string;
}
/** A diagram's payload, with the payloads of the rest of its family, laid out together. */
export type PreparedDiagram = ViewerPayload & { siblings?: { path: string; payload: ViewerPayload }[] };
/** A diagram a document links to, under its `section` heading, with the element its link names. */
export interface DiagramReference { workId: string; path: string; title: string; provenance: Provenance; section: string | null; element: string | null }
export interface DiagramIndexEntry { workId: string; path: string; title: string; provenance: Provenance }
/**
 * One version of a model in its history across the project: a capture, or a proposal over one. The
 * captures follow each other in time; a proposal branches off the diagram it starts from.
 */
export interface DiagramHistoryEntry {
  workId: string;
  workTitle: string;
  path: string;
  title: string;
  role: 'capture' | 'proposal';
  /** When a capture was taken; a proposal's, when the capture it starts from was. */
  capturedAt: string | null;
  /** The version it follows: a capture the one before it, a proposal the diagram it starts from. */
  parent: { workId: string; path: string } | null;
  /** A proposal its work item captured nothing after: a branch not built, or not yet. */
  leaf: boolean;
  /** A capture's copies in other work items (or under other names), which are this version too. */
  copies: { workId: string; path: string }[];
}

/** Diagram files larger than this are listed with a problem and not read. */
const fileLimit = 4 * 1024 * 1024;
export const isDiagram = (file: string) => /\.puml$/i.test(file);
const digest = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** The capture a diagram's provenance names: its own, or the nearest one its baselines lead to. */
function captureOf(summary: DiagramSummary, byPath: Map<string, DiagramSummary>): CaptureSource | null {
  const seen = new Set<string>();
  for (let at: DiagramSummary | undefined = summary; at && !seen.has(at.path); at = at.baseline ? byPath.get(at.baseline) : undefined) {
    if (at.capture) return at.capture;
    seen.add(at.path);
  }
  return null;
}

/** What a diagram was captured from (see DiagramEntry.source), or null. */
function sourceOf(summary: DiagramSummary, capture: CaptureSource | null): string | null {
  const identity = capture?.source?.identity;
  return identity ? [summary.profile ?? '', capture.source?.kind ?? '', identity].join(' ') : null;
}

/** Describes a work folder's diagram files for the catalog. */
function describeFiles(files: DiagramFile[], oversized: string[] = []): DiagramEntry[] {
  const summaries = coord.describeDiagrams(files);
  const byPath = new Map(summaries.map(summary => [summary.path, summary]));
  const texts = new Map(files.map(file => [file.path, file.text]));
  const entries: DiagramEntry[] = summaries.map(summary => ({
    path: summary.path, title: summary.title, kind: summary.kind, role: summary.role, profile: summary.profile,
    baseline: summary.baseline, family: summary.family, scenarioOf: summary.scenario?.of ?? null,
    capturedAt: summary.capture?.capturedAt ?? null, coverage: summary.capture?.coverage.status ?? null,
    source: sourceOf(summary, captureOf(summary, byPath)),
    provenance: describeProvenance({ role: summary.role, profile: summary.profile, capture: captureOf(summary, byPath) }),
    problems: summary.problems, valid: summary.valid, revision: digest(texts.get(summary.path) ?? ''),
  }));
  for (const file of oversized) {
    entries.push({
      path: file, title: file.replace(/^.*\//, '').replace(/\.[^.]*$/, ''), kind: null, role: 'diagram', profile: null, baseline: null, family: null, scenarioOf: null,
      capturedAt: null, coverage: null, source: null, provenance: describeProvenance(null), valid: false, revision: '',
      problems: [{ line: 1, column: 1, code: 'TOO_LARGE', message: `This file is larger than ${fileLimit / 1048576} MB, too large to be a diagram.`, severity: 'error', path: file }],
    });
  }
  return entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

interface Read { files: DiagramFile[]; oversized: string[]; key: string; content: string }

/** Laid-out families kept on disk, at most; the least recently used go first. */
const keptLayouts = 200;
const packed = promisify(gzip), unpacked = promisify(gunzip);

/**
 * Laid-out families on disk, so a diagram opens at once after a restart: each in a file named for the
 * layout's version and the contents it was laid out from, read whichever work item holds them.
 */
class LayoutStore {
  private writes = 0;
  private readonly folder: string;
  constructor(folder: string) { this.folder = folder; }
  private file(key: string) { return path.join(this.folder, createHash('sha256').update(coord.layoutVersion() + '\0' + key).digest('hex').slice(0, 40) + '.json.gz'); }
  async read(key: string): Promise<Map<string, ViewerPayload> | null> {
    try {
      const file = this.file(key);
      const entries = JSON.parse((await unpacked(await readFile(file))).toString('utf8')) as [string, ViewerPayload][];
      const now = new Date();
      void utimes(file, now, now).catch(() => undefined);
      return new Map(entries);
    } catch { return null; }
  }
  async write(key: string, payloads: Map<string, ViewerPayload>) {
    const file = this.file(key), temporary = file + '.' + process.pid + '.tmp';
    try {
      await mkdir(this.folder, { recursive: true });
      await writeFile(temporary, await packed(JSON.stringify([...payloads])));
      await rename(temporary, file);
      if (++this.writes % 16 === 1) await this.prune();
    } catch { await rm(temporary, { force: true }).catch(() => undefined); }
  }
  /** Leaves the most recently used families. */
  private async prune() {
    const names = (await readdir(this.folder)).filter(name => name.endsWith('.json.gz'));
    if (names.length <= keptLayouts) return;
    const dated = await Promise.all(names.map(async name => ({ name, used: (await stat(path.join(this.folder, name)).catch(() => null))?.mtimeMs ?? 0 })));
    dated.sort((first, second) => second.used - first.used);
    await Promise.all(dated.slice(keptLayouts).map(item => rm(path.join(this.folder, item.name), { force: true })));
  }
}

/** The diagrams of a planning folder's work items. Descriptions and layouts are kept per content, so a change to any file is seen at once. */
export class DiagramCatalog {
  private described = new Map<string, DiagramEntry[]>();
  private layouts = new Map<string, Promise<Map<string, ViewerPayload>>>();
  private store: LayoutStore | null;
  readonly planningRoot: string;
  /** `layoutFolder`: where laid-out families are kept across restarts; without it, only while open. */
  constructor(planningRoot: string, options: { layoutFolder?: string | null } = {}) {
    this.planningRoot = planningRoot;
    this.store = options.layoutFolder ? new LayoutStore(options.layoutFolder) : null;
  }

  private work(snapshot: PlanningIndex, id: string) {
    const work = snapshot.work.find(item => item.id === id);
    if (!work) throw new PlanningError('Choose an indexed work item.', 404);
    return work;
  }
  private same(snapshot: PlanningIndex) {
    return (first: string, second: string) => samePath(first, second, snapshot.caseSensitivePaths ?? true, snapshot.normalizationInsensitivePaths ?? false);
  }
  /** The work item's diagram files, read from inside the planning folder. */
  private async read(snapshot: PlanningIndex, work: IndexedWork): Promise<Read> {
    const files: DiagramFile[] = [], oversized: string[] = [];
    for (const document of snapshot.documents) {
      if (document.workId !== work.id || !isDiagram(document.path)) continue;
      const relative = workRelative(document.path, work.path);
      try {
        const filename = await resolveDocument(this.planningRoot, document.path);
        if ((await stat(filename)).size > fileLimit) { oversized.push(relative); continue; }
        files.push({ path: relative, text: await readFile(filename, 'utf8') });
      } catch { /* A file removed since the index was read is no longer listed. */ }
    }
    const content = [...files.map(file => file.path + ':' + digest(file.text)), ...oversized].join('\0');
    return { files, oversized, key: work.id + '\0' + content, content };
  }
  private describe(read: Read) {
    let entries = this.described.get(read.key);
    if (!entries) {
      entries = describeFiles(read.files, read.oversized);
      this.described.set(read.key, entries);
      if (this.described.size > 32) this.described.delete(this.described.keys().next().value!);
    }
    return entries;
  }

  /** A work item's diagrams, by path. */
  async list(snapshot: PlanningIndex, workId: string): Promise<DiagramEntry[]> {
    return this.describe(await this.read(snapshot, this.work(snapshot, workId)));
  }

  /**
   * A diagram's viewer payload. A member of a family comes with the payloads of the others, from one
   * layout, so a client switches among them without asking again.
   */
  async prepared(snapshot: PlanningIndex, workId: string, diagram: string): Promise<PreparedDiagram> {
    const read = await this.read(snapshot, this.work(snapshot, workId));
    const entry = this.describe(read).find(item => item.path === diagram);
    if (!entry) throw new PlanningError('This diagram is not in the work folder.', 404);
    if (!entry.valid) throw new PlanningError('This diagram has problems and cannot be drawn.', 409);
    const root = entry.family ?? entry.path;
    const key = read.key + '\0' + root;
    let pending = this.layouts.get(key);
    if (!pending) {
      const store = this.store, stored = read.content + '\0' + root;
      pending = (async () => {
        const kept = await store?.read(stored);
        if (kept) return kept;
        const { prepared } = await coord.prepareDiagrams({ files: read.files, paths: [root] });
        const payloads = new Map([...prepared].map(([file, viewer]) => [file, viewer.payload]));
        await store?.write(stored, payloads);
        return payloads;
      })();
      this.layouts.set(key, pending);
      if (this.layouts.size > 8) this.layouts.delete(this.layouts.keys().next().value!);
      pending.catch(() => this.layouts.delete(key));
    }
    let payloads: Map<string, ViewerPayload>;
    try { payloads = await pending; }
    catch (error) { throw new PlanningError('This diagram cannot be drawn: ' + (error instanceof Error ? error.message.split('\n')[0] : 'unknown error'), 409); }
    const own = payloads.get(diagram);
    if (!own) throw new PlanningError('This diagram cannot be drawn.', 409);
    const siblings = [...payloads].filter(([path]) => path !== diagram).map(([path, payload]) => ({ path, payload }));
    return siblings.length ? { ...own, siblings } : own;
  }

  /** The diagrams a document links to, each under the heading its link sits under. */
  async references(snapshot: PlanningIndex, workId: string | undefined, filename: string): Promise<DiagramReference[]> {
    const same = this.same(snapshot);
    const document = snapshot.documents.find(file => same(file.path, filename));
    if (workId) this.work(snapshot, workId);
    // A work item's documents, and the planning folder's documents outside every work item.
    if (!document || (document.workId !== null && document.workId !== workId)) throw new PlanningError('Choose an indexed document of this work item or of the planning folder.', 403);
    if (!/\.md$/i.test(document.path)) return [];
    const content = await readDocument(this.planningRoot, document.path);
    // The Markdown parser loads only when a document's diagram links are read.
    const { diagramLinks } = await import('./diagramLinks.ts');
    const listed = new Map<string, Promise<DiagramEntry[]>>();
    const results: DiagramReference[] = [];
    for (const link of diagramLinks(content.body, document.path)) {
      const target = snapshot.documents.find(file => same(file.path, link.target) && file.workId);
      const work = target && snapshot.work.find(item => item.id === target.workId);
      if (!target || !work) continue;
      if (!listed.has(work.id)) listed.set(work.id, this.list(snapshot, work.id));
      const entry = (await listed.get(work.id)!).find(item => item.path === workRelative(target.path, work.path));
      if (entry) results.push({ workId: work.id, path: entry.path, title: entry.title, provenance: entry.provenance, section: link.section, element: link.element });
    }
    return results;
  }

  /** Every diagram of the planning folder, for quick open. */
  async index(snapshot: PlanningIndex): Promise<DiagramIndexEntry[]> {
    const counts = this.counts(snapshot);
    const entries: DiagramIndexEntry[] = [];
    for (const work of snapshot.work) {
      if (!counts[work.id]) continue;
      try { for (const entry of await this.list(snapshot, work.id)) entries.push({ workId: work.id, path: entry.path, title: entry.title, provenance: entry.provenance }); }
      catch { /* A work item whose diagrams cannot be read offers none. */ }
    }
    return entries;
  }

  /**
   * Every model's history across the planning folder, by its source (DiagramEntry.source): its
   * captures in time, each followed by the proposals over it. A capture copied into another work item
   * (the same file, taken at the same time) is one version, where it first appears.
   */
  async histories(snapshot: PlanningIndex): Promise<Map<string, DiagramHistoryEntry[]>> {
    const counts = this.counts(snapshot);
    const found: { work: IndexedWork; entry: DiagramEntry }[] = [];
    for (const work of snapshot.work) {
      if (!counts[work.id]) continue;
      try {
        for (const entry of await this.list(snapshot, work.id))
          if (entry.valid && entry.source && (entry.role === 'capture' || entry.role === 'proposal')) found.push({ work, entry });
      } catch { /* A work item whose diagrams cannot be read adds none. */ }
    }
    const histories = new Map<string, DiagramHistoryEntry[]>();
    for (const source of new Set(found.map(item => item.entry.source!))) {
      const members = found.filter(item => item.entry.source === source);
      // Each file by work item and path, and the version a copied capture is one with.
      const at = (workId: string, path: string) => workId + '\0' + path;
      const same = new Map<string, string>();
      const first = new Map<string, string>();
      for (const { work, entry } of members.filter(item => item.entry.role === 'capture')) {
        const copy = entry.capturedAt + '\0' + entry.revision;
        if (!first.has(copy)) first.set(copy, at(work.id, entry.path));
        same.set(at(work.id, entry.path), first.get(copy)!);
      }
      const byFile = new Map(members.map(item => [at(item.work.id, item.entry.path), item]));
      const captures = members
        .filter(item => item.entry.role === 'capture' && same.get(at(item.work.id, item.entry.path)) === at(item.work.id, item.entry.path))
        .sort((a, b) => (a.entry.capturedAt ?? '').localeCompare(b.entry.capturedAt ?? '') || a.work.id.localeCompare(b.work.id));
      const proposals = members.filter(item => item.entry.role === 'proposal');
      // The capture a proposal starts from, through its baselines and the copies they are one with.
      const captureFor = (workId: string, path: string | null): string | null => {
        const seen = new Set<string>();
        for (let file = path; file && !seen.has(file); ) {
          seen.add(file);
          const key = at(workId, file);
          if (same.has(key)) return same.get(key)!;
          file = byFile.get(key)?.entry.baseline ?? null;
        }
        return null;
      };
      const entries: DiagramHistoryEntry[] = [];
      const add = ({ work, entry }: { work: IndexedWork; entry: DiagramEntry }, parent: string | null, capturedAt: string | null, leaf: boolean) => {
        const [parentWork, parentPath] = parent ? parent.split('\0') : [];
        const key = at(work.id, entry.path);
        const copies = [...same].filter(([copy, version]) => version === key && copy !== key).map(([copy]) => ({ workId: copy.split('\0')[0], path: copy.split('\0')[1] }));
        entries.push({
          workId: work.id, workTitle: work.title ?? work.id, path: entry.path, title: entry.title, role: entry.role as 'capture' | 'proposal',
          capturedAt, parent: parent ? { workId: parentWork, path: parentPath } : null, leaf, copies,
        });
      };
      let previous: string | null = null;
      for (const capture of captures) {
        const key = at(capture.work.id, capture.entry.path);
        add(capture, previous, capture.entry.capturedAt, false);
        previous = key;
        // Its proposals, in their work items' order: each branches off the diagram it starts from.
        for (const proposal of proposals.filter(item => captureFor(item.work.id, item.entry.baseline) === key).sort((a, b) => a.work.id.localeCompare(b.work.id) || a.entry.title.localeCompare(b.entry.title))) {
          const base = proposal.entry.baseline ? at(proposal.work.id, proposal.entry.baseline) : key;
          const parent = same.get(base) ?? (byFile.has(base) ? base : key);
          // Built where its work item captured the model again after the capture it starts from.
          const built = members.some(item => item.work.id === proposal.work.id && item.entry.role === 'capture' && (item.entry.capturedAt ?? '') > (capture.entry.capturedAt ?? ''));
          add(proposal, parent, capture.entry.capturedAt, !built);
        }
      }
      histories.set(source, entries);
    }
    return histories;
  }

  /** Diagram files per work item, for list indicators. */
  counts(snapshot: PlanningIndex): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const document of snapshot.documents) if (document.workId && isDiagram(document.path)) counts[document.workId] = (counts[document.workId] ?? 0) + 1;
    return counts;
  }
}
