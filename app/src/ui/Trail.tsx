import type { ReactNode } from 'react';
import { Breadcrumbs } from '@envsemble/envui';
import type { Snapshot, Target } from '../types';
import { hubPlace, workTarget } from '../navigation/targets';
import { workNumber, wholeNumber } from './format';
import { useWindow } from '../window/windowContext';
import { ProjectAvatar } from '../projects/ProjectMenu';
import { workParts } from '../plan/parts';

type Crumb = { label: ReactNode; target?: Target };

/**
 * The crumbs that name a work item: its number (#0005-1); for a part of a work item of several, the
 * work item's number, which opens its first part, then the part (#0005 › Part 2). The last opens the
 * work too, unless the page is the work's own (`here`).
 */
export function workCrumbs(id: string, snapshot: Pick<Snapshot, 'work'>, here = false): Crumb[] {
  const work = snapshot.work.find(item => item.id === id);
  const parts = work && workParts(work, snapshot);
  const own = here ? undefined : workTarget(id);
  return parts
    ? [{ label: wholeNumber(parts.whole.id), target: workTarget(parts.whole.id) }, { label: 'Part ' + parts.parts[parts.open].number, target: own }]
    : [{ label: workNumber(id), target: own }];
}

/**
 * The breadcrumbs of a page of a project: Plans (every plan), the project with its avatar (its plans),
 * then, on a page of a work item (`work`), the crumbs that name it (workCrumbs: #0005-1, or #0005 ›
 * Part 2 for a part; #0005 alone for a page of the `whole` work item of several parts, as its plan
 * opened at its first part and its statistics), then the
 * items given, the last the current page. On the work's own page (`here`), its crumbs end the trail:
 * Plans › Northwind › #0005 › Part 2.
 */
export function Trail({ items = [], work, here = false, whole = false }: { items?: Crumb[]; work?: string; here?: boolean; whole?: boolean }) {
  const { open, go, projectId, projectName, snapshot } = useWindow();
  // A page of the whole work item, not of one part (its statistics): its number alone.
  const named = work ? whole ? [{ label: wholeNumber(work), target: here ? undefined : workTarget(work) }] : workCrumbs(work, snapshot, here) : [];
  const crumbs = [...named, ...items];
  return <Breadcrumbs className="breadcrumb" wrap={false} items={[
    { label: 'Plans', onClick: () => go(hubPlace()) },
    { label: <><ProjectAvatar project={{ id: projectId, name: projectName }} />{projectName}</>, onClick: () => go(hubPlace(projectId)) },
    ...crumbs.map(item => ({ label: item.label, onClick: item.target ? () => open(item.target!) : undefined })),
  ]} />;
}
