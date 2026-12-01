// What a work item has for the person to open, beside its plan: its slates, the one it asks about
// marked, and its diagrams, each file a row with its layer named.
import type { DiagramEntry, Snapshot, Work } from '../types';
import { familyLayers } from '../diagrams/layers';

/** A slate of the work item that asks for the person: its folder, its name and what it asks. */
export interface SlateAsk { folder: string; name: string; text: string }
/**
 * The work item's slates that ask for the person, as the host has them (`attention`, by folder): the
 * one its state names, or what a `page.json` from before slates asked while its state names none.
 */
export function slateAsks(work: Pick<Work, 'path'>, snapshot: Pick<Snapshot, 'attention'>): SlateAsk[] {
  return Object.entries(snapshot.attention ?? {}).flatMap(([folder, text]) => {
    const match = folder.startsWith(work.path + '/') ? /^(?:slates|pages)\/([^/]+)$/.exec(folder.slice(work.path.length + 1)) : null;
    return match ? [{ folder, name: match[1], text }] : [];
  });
}

/** A diagram as its row says it: the file to open, its title, and the layer it is of its diagram (Captured, a date, Proposal 2, Scenario), if any. */
export interface DiagramRow { path: string; title: string; layer: string | null }
/**
 * A work item's diagrams, one row per file as the host lists them, so the list is as long as the
 * work item's count of diagrams before it arrives; the layers of one diagram follow its first file
 * in their order (the first capture, later captures, proposals), each named by its layer.
 */
export function diagramRows(entries: readonly DiagramEntry[]): DiagramRow[] {
  const rows: DiagramRow[] = [];
  const placed = new Set<string>();
  for (const entry of entries) {
    if (placed.has(entry.path)) continue;
    const layers = entry.family ? familyLayers(entries, entry.family) : [];
    for (const layer of layers) if (!placed.has(layer.path)) { placed.add(layer.path); rows.push({ path: layer.path, title: layer.title, layer: layer.label }); }
    // A file of a family that cannot be drawn is no layer: it is a row as itself.
    if (placed.has(entry.path)) continue;
    placed.add(entry.path);
    rows.push({ path: entry.path, title: entry.title, layer: entry.role === 'scenario' ? 'Scenario' : null });
  }
  return rows;
}

/** Where a slate is in its work folder (`slates/<name>`), as what the user has opened names it. */
export const slateKey = (work: Pick<Work, 'path'>, slate: { path: string }) => slate.path.startsWith(work.path + '/') ? slate.path.slice(work.path.length + 1) : slate.path;
/** A work item's slates and diagrams by their path in its work folder, each with its revision (a diagram's digest; none for a slate). */
export function shelfFiles(work: Pick<Work, 'path' | 'slates'>, diagrams: readonly DiagramEntry[]): Record<string, string> {
  return Object.fromEntries([...(work.slates ?? []).map(slate => [slateKey(work, slate), ''] as const), ...diagrams.map(entry => [entry.path, entry.revision] as const)]);
}
