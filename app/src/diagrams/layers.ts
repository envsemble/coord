import { shortDate, shortDateTime, workNumber } from '../ui/format';
import type { DiagramHistoryEntry } from '../types';

/** What a diagram's layers need of each file of its family. */
export interface LayerEntry { path: string; title: string; role: string; family: string | null; capturedAt: string | null; valid: boolean }
export interface Layer { path: string; title: string; kind: 'capture' | 'proposal'; label: string }

/**
 * A diagram's layers: the files of its family, which are one diagram, each laid out on its own. The first capture
 * comes first, then the later captures by date, then the proposals by title. A diagram alone, or the
 * only valid file of its family, has none.
 */
export function familyLayers(diagrams: readonly LayerEntry[], path: string): Layer[] {
  const family = diagrams.find(diagram => diagram.path === path)?.family;
  if (!family) return [];
  const members = diagrams.filter(diagram => diagram.family === family && diagram.valid);
  const order = (diagram: LayerEntry) => diagram.path === family ? 0 : diagram.role === 'capture' ? 1 : 2;
  members.sort((a, b) => order(a) - order(b) || (a.capturedAt ?? '').localeCompare(b.capturedAt ?? '') || a.title.localeCompare(b.title, undefined, { numeric: true }));
  if (members.length < 2) return [];
  const proposals = members.filter(member => member.role !== 'capture');
  const told = apart(proposals.map(member => member.title));
  let proposal = 0;
  // A capture's date, with its time when another capture of the family has that date too.
  const days = members.filter(member => member.role === 'capture').map(member => shortDate(member.capturedAt));
  const dated = (value: string | null) => days.filter(day => day === shortDate(value)).length > 1 ? shortDateTime(value) : shortDate(value);
  const layers = members.map(member => {
    const capture = member.role === 'capture';
    // A word or two each: a capture by when it was taken, a proposal by the words that tell its title from
    // the others', or else by its place among them.
    const label = capture ? dated(member.capturedAt) || 'Captured'
      : proposals.length === 1 ? 'Proposal' : told?.get(member.title) ?? 'Proposal ' + ++proposal;
    return { path: member.path, title: member.title, kind: capture ? 'capture' : 'proposal', label } as Layer;
  });
  // Captures of one minute: told apart by their titles where those differ, or their files' names, or else
  // counted in order.
  const alike = (layer: Layer) => layers.filter(other => other.kind === 'capture' && other.label === layer.label);
  const seen = new Map<string, number>();
  return layers.map(layer => {
    const twins = layer.kind === 'capture' ? alike(layer) : [];
    if (twins.length < 2) return layer;
    const titled = apart(twins.map(twin => twin.title))?.get(layer.title) ?? apart(twins.map(twin => stem(twin.path)))?.get(stem(layer.path));
    if (titled) return { ...layer, label: titled };
    const count = (seen.get(layer.label) ?? 0) + 1;
    seen.set(layer.label, count);
    return { ...layer, label: layer.label + ' · ' + count };
  });
}

/** A file's name without its folder and extension. */
const stem = (path: string) => path.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');

/**
 * What tells titles apart: each less the words all of them begin and end with ("Running parts today", "Running
 * parts after the merge": "Today", "After the merge"), or null when that leaves one empty, long or like another.
 */
function apart(titles: readonly string[]): Map<string, string> | null {
  if (titles.length < 2) return null;
  const words = titles.map(title => title.trim().split(/\s+/));
  const shortest = Math.min(...words.map(w => w.length));
  const same = (at: (w: string[]) => string) => words.every(w => at(w).toLowerCase() === at(words[0]).toLowerCase());
  let head = 0;
  while (head < shortest && same(w => w[head])) head++;
  let tail = 0;
  while (tail < shortest - head && same(w => w[w.length - 1 - tail])) tail++;
  const rest = words.map(w => w.slice(head, w.length - tail).join(' '));
  if (rest.some(r => !r || r.length > 24) || new Set(rest.map(r => r.toLowerCase())).size < rest.length) return null;
  return new Map(titles.map((title, i) => [title, rest[i][0].toUpperCase() + rest[i].slice(1)]));
}

/** The layer `delta` steps from `path`, wrapping round at either end. */
export function stepLayer(layers: readonly Layer[], path: string, delta: number): string | null {
  if (!layers.length) return null;
  const at = Math.max(0, layers.findIndex(layer => layer.path === path));
  return layers[(at + delta + layers.length * Math.abs(delta)) % layers.length].path;
}

/** A version of a model's history, by its work item and path. */
export const historyKey = (entry: Pick<DiagramHistoryEntry, 'workId' | 'path'>) => entry.workId + '\u0000' + entry.path;

/**
 * What the history's scrubber calls each version, with its work item's number: a capture by when it was
 * taken (with the time where another was taken that day), a proposal by the words that tell its title
 * from the others' over the same version, or as a proposal; one its work item built nothing from is
 * marked as a branch left.
 */
export function historyLabels(entries: readonly DiagramHistoryEntry[]): { key: string; label: string }[] {
  const days = entries.filter(entry => entry.role === 'capture').map(entry => shortDate(entry.capturedAt));
  const dated = (value: string | null) => days.filter(day => day === shortDate(value)).length > 1 ? shortDateTime(value) : shortDate(value);
  return entries.map(entry => {
    let name: string;
    if (entry.role === 'capture') name = dated(entry.capturedAt) || 'Captured';
    else {
      const siblings = entries.filter(other => other.role === 'proposal' && other.parent && entry.parent && historyKey(other.parent) === historyKey(entry.parent));
      name = (siblings.length > 1 && apart(siblings.map(other => other.title))?.get(entry.title)) || entry.title || 'Proposal';
      if (entry.leaf) name += ', not built';
    }
    return { key: historyKey(entry), label: name + ' · ' + workNumber(entry.workId) };
  });
}
