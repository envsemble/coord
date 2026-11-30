import { useEffect, useState } from 'react';
import { api } from '../api';
import type { DiagramEntry } from '../types';

/** The lists last read, by project and work item: a list shown again starts from it, so it does not draw empty first. */
const lastRead = new Map<string, DiagramEntry[]>();

/**
 * A work item's diagrams as the host lists them, read again whenever the project's files are
 * (`files`), and kept when they read the same; null until first read, and an empty list when they
 * cannot be read.
 */
export function useDiagramList(projectId: string, workId: string, files: number): DiagramEntry[] | null {
  const key = projectId + '\n' + workId;
  const [read, setRead] = useState<{ key: string; list: DiagramEntry[] } | null>(() => lastRead.has(key) ? { key, list: lastRead.get(key)! } : null);
  useEffect(() => {
    let current = true;
    const keep = (list: DiagramEntry[]) => {
      if (!current) return;
      lastRead.set(key, list);
      setRead(previous => previous?.key === key && JSON.stringify(previous.list) === JSON.stringify(list) ? previous : { key, list });
    };
    api.diagrams(projectId, workId).then(keep, () => keep([]));
    return () => { current = false; };
  }, [key, files]);
  return read?.key === key ? read.list : lastRead.get(key) ?? null;
}
