// What a work item has for the person to open, beside its plan: its slates, the one it asks about
// marked, and its diagrams, each file a row with its layer named.
import type { DiagramEntry, Snapshot, Work } from '../types';
import { familyLayers } from '../diagrams/layers';
import { slateTitle } from '../ui/format';

/** A slate of the work item that asks for the person: its folder, its name, what it is called (slateTitle) and what it asks. */
export interface SlateAsk { folder: string; name: string; title: string; text: string }
/**
 * The work item's slates that ask for the person, as the host has them (`attention`, by folder): the
 * one its state names, or what a `page.json` from before slates asked while its state names none.
 */
export function slateAsks(work: Pick<Work, 'path' | 'slates'>, snapshot: Pick<Snapshot, 'attention'>): SlateAsk[] {
  return Object.entries(snapshot.attention ?? {}).flatMap(([folder, text]) => {
    const match = folder.startsWith(work.path + '/') ? /^(?:slates|pages)\/([^/]+)$/.exec(folder.slice(work.path.length + 1)) : null;
    return match ? [{ folder, name: match[1], title: slateTitle(work.slates?.find(slate => slate.path === folder) ?? { name: match[1] }), text }] : [];
  });
}

/**
 * A diagram as its row says it: the file to open, its title, what the row shows of it (`name`), the
 * layer it is of its diagram (Captured, a date, Proposal 2, Scenario), if any, and whether it is a
 * later layer of the diagram on the row before (`nested`).
 */
export interface DiagramRow { path: string; title: string; name: string; layer: string | null; nested: boolean }
/**
 * A work item's diagrams, one row per file as the host lists them, so the list is as long as the
 * work item's count of diagrams before it arrives; the layers of one diagram follow its first file
 * in their order (the first capture, later captures, proposals), each named by its layer. A later
 * layer is nested under the first, its name without the start the layers' titles share
 * ("Checkout · proposed payment methods" under "Checkout · captured TypeScript" says "Proposed payment
 * methods"), and the first is named by that start ("Checkout", its layer Captured).
 */
export function diagramRows(entries: readonly DiagramEntry[]): DiagramRow[] {
  const rows: DiagramRow[] = [];
  const placed = new Set<string>();
  for (const entry of entries) {
    if (placed.has(entry.path)) continue;
    const layers = entry.family ? familyLayers(entries, entry.family) : [];
    const shared = sharedStart(layers.map(layer => layer.title));
    layers.forEach((layer, index) => {
      if (placed.has(layer.path)) return;
      placed.add(layer.path);
      const own = layer.title.slice(shared);
      // The first is the diagram, named by the start its layers share where they share one: its layer says the rest.
      const name = index ? own.charAt(0).toUpperCase() + own.slice(1) : shared ? layer.title.slice(0, shared - ' · '.length) : layer.title;
      rows.push({ path: layer.path, title: layer.title, name, layer: layer.label, nested: index > 0 });
    });
    // A file of a family that cannot be drawn is no layer: it is a row as itself.
    if (placed.has(entry.path)) continue;
    placed.add(entry.path);
    rows.push({ path: entry.path, title: entry.title, name: entry.title, layer: entry.role === 'scenario' ? 'Scenario' : null, nested: false });
  }
  return rows;
}

/** How long the start is that titles share, in whole parts before a " · " ("Checkout · "); 0 when they share none. */
function sharedStart(titles: readonly string[]): number {
  if (titles.length < 2) return 0;
  const parts = titles.map(title => title.split(' · '));
  let shared = 0, length = 0;
  // Never all of a title: each keeps a part of its own.
  while (parts.every(each => each.length > shared + 1 && each[shared] === parts[0][shared])) length += parts[0][shared++].length + 3;
  return length;
}

/** Where a slate is in its work folder (`slates/<name>`), as what the user has opened names it. */
export const slateKey = (work: Pick<Work, 'path'>, slate: { path: string }) => slate.path.startsWith(work.path + '/') ? slate.path.slice(work.path.length + 1) : slate.path;
/** A work item's slates and diagrams by their path in its work folder, each with its revision (a diagram's digest; none for a slate). */
export function shelfFiles(work: Pick<Work, 'path' | 'slates'>, diagrams: readonly DiagramEntry[]): Record<string, string> {
  return Object.fromEntries([...(work.slates ?? []).map(slate => [slateKey(work, slate), ''] as const), ...diagrams.map(entry => [entry.path, entry.revision] as const)]);
}
