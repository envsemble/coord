// Which folders of a work item are its slates, from the paths alone: no file system here, so the
// host's reading and a window (deriving them for a host from before slates were listed) share it.
// A slate is a folder of `slates/` (or `pages/`, from before) that holds a file.

/** A slate of a work item: its name (its folder's), and its folder relative to the work folder (`slates/<name>`, or `pages/<name>` from before). */
export interface SlateListing { name: string; folder: string }

/**
 * The slates among the folders given (relative paths below one root, such as a planning folder's
 * folders): each `<owner>/slates/<name>` and `<owner>/pages/<name>` whose owner is one of `owners`,
 * by owner, sorted by name, the one in `slates/` where both have a name.
 */
export function slatesAmong(folders: readonly string[], owners: readonly string[]): Map<string, SlateListing[]> {
  const known = new Set(owners);
  const found = new Map<string, Map<string, SlateListing>>();
  for (const folder of folders) {
    const match = /^(.+)\/(slates|pages)\/([^/]+)$/.exec(folder);
    if (!match || !known.has(match[1]) || match[3].startsWith('.')) continue;
    const [, owner, kind, name] = match;
    const named = found.get(owner) ?? new Map<string, SlateListing>();
    found.set(owner, named);
    if (kind === 'slates' || !named.has(name)) named.set(name, { name, folder: kind + '/' + name });
  }
  return new Map([...found].map(([owner, named]) => [owner, [...named.values()].sort((a, b) => a.name.localeCompare(b.name))]));
}

/** The slates of the work folder `workPath` among the files given (relative paths below the same root, outside hidden and build folders): the folders that hold one. */
export function slatesInFiles(workPath: string, files: readonly string[]): SlateListing[] {
  const folders = new Set<string>();
  for (const file of files) {
    const match = file.startsWith(workPath + '/') ? /^(slates|pages)\/([^/]+)\//.exec(file.slice(workPath.length + 1)) : null;
    if (match) folders.add(workPath + '/' + match[1] + '/' + match[2]);
  }
  return slatesAmong([...folders], [workPath]).get(workPath) ?? [];
}
