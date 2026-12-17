// Whether a project's statistics stand beside its roadmap: from a width that holds both, the statistics
// at their narrowest (RoadmapPage), the chart of the tokens and two lanes of the roadmap (below it, the
// statistics are a page of their own, by period). The window and the page ask the same question.
import { useSyncExternalStore } from 'react';

const query = '(min-width: 78rem)';
const subscribe = (listener: () => void) => { const media = matchMedia(query); media.addEventListener('change', listener); return () => media.removeEventListener('change', listener); };

export function useSplit(): boolean {
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}
