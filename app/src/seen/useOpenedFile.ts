// Remember a slate or diagram as opened while it shows, at the revision shown (a diagram's digest;
// none for a slate), so the plan page stops marking it New or Updated.
import { useEffect } from 'react';
import type { DiagramEntry, Work } from '../types';
import { useWindow } from '../window/windowContext';
import { filesPatch, openedFiles, workSubject } from './marks';
import { recordOrStart, rememberWork, useSeenRecord } from './seenStore';
import { shelfFiles } from '../plan/shelf';

/**
 * Remember that `path` (in the work folder) is open at `revision`. `diagrams` is the work item's
 * diagram list, null until read: the first time something of work the app has known since it began
 * remembering is opened, everything it has counts as seen, so the list is waited for.
 */
export function useOpenedFile(work: Work, path: string | null, revision: string, diagrams: readonly DiagramEntry[] | null) {
  const { projectId, snapshot } = useWindow();
  const record = useSeenRecord(projectId);
  // Closed work is never marked, and the hub forgets it: nothing to remember.
  const known = record !== undefined && path !== null && diagrams !== null && work.location !== 'archived';
  const opened = known ? openedFiles(record, work.id)?.[path] : undefined;
  useEffect(() => {
    if (!known || opened === revision) return;
    const subjects = snapshot.work.map(workSubject);
    const patch = filesPatch(recordOrStart(record, subjects), work.id, shelfFiles(work, diagrams), { path, revision });
    if (patch) rememberWork(projectId, work.id, patch, subjects);
  }, [known, opened, revision, path, work.id, projectId]);
}
