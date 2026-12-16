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
 * A diagram as its card says it: the file to open, its title, what the card shows of it (`name`),
 * what it says under the name (`layer`: a scenario, or how many versions it has), and, for a diagram
 * of several versions, every file it stands for (`paths`) and each version's label, in order.
 */
export interface DiagramRow { path: string; title: string; name: string; layer: string | null; paths: string[]; versions: string[] }
/**
 * A work item's diagrams, one card per diagram: the versions of one (its first capture, later
 * captures, proposals) are one card, named by the start their titles share ("Checkout" for
 * "Checkout · captured" and "Checkout · proposed payment methods"), which opens its latest capture;
 * the viewer steps through the rest. A file of a family that cannot be drawn is a card of its own.
 */
export function diagramRows(entries: readonly DiagramEntry[]): DiagramRow[] {
  const rows: DiagramRow[] = [];
  const placed = new Set<string>();
  for (const entry of entries) {
    if (placed.has(entry.path)) continue;
    const layers = entry.family ? familyLayers(entries, entry.family) : [];
    if (layers.some(layer => layer.path === entry.path)) {
      for (const layer of layers) placed.add(layer.path);
      const shared = sharedStart(layers.map(layer => layer.title));
      const latest = layers.filter(layer => layer.kind === 'capture').at(-1) ?? layers[0];
      rows.push({
        path: latest.path, title: latest.title,
        name: shared ? layers[0].title.slice(0, shared - ' · '.length) : layers[0].title,
        layer: layers.length + ' versions', paths: layers.map(layer => layer.path), versions: layers.map(layer => layer.label),
      });
    }
    if (placed.has(entry.path)) continue;
    placed.add(entry.path);
    rows.push({ path: entry.path, title: entry.title, name: entry.title, layer: entry.role === 'scenario' ? 'Scenario' : null, paths: [entry.path], versions: [] });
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
