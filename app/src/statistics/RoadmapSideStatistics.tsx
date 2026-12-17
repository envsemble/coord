// A project's statistics beside its roadmap, set in type alone: the time the roadmap shows, which
// follows it as it moves and zooms, with its tokens, agent time and plans completed; the work items its
// tokens went to, most first; the models that used them; and, last and quieter, the project's totals.
import { useEffect, useMemo, useState } from 'react';
import { Link, Text, VisuallyHidden } from '@envsemble/envui';
import { api } from '../api';
import { compactNumber, duration, plural, shortDate } from '../ui/format';
import { ModelName } from '../ui/ModelName';
import { ModelSwatch } from '../ui/statistics';
import { workTarget } from '../navigation/targets';
import { useWindow } from '../window/windowContext';
import type { ProjectStatistics } from '../types';

const day = 86_400_000;
const iso = (time: number) => new Date(time).toISOString();
/** Whole days from one day's start to another's, whatever clocks changed between. */
const daysBetween = (from: number, to: number) => Math.max(1, Math.round((to - from) / day));

/** The time the roadmap shows, by whole days, and where it starts and ends. */
export interface ShownTime { from: number; to: number; first: number; now: number }

/** The host's statistics for a time, the last ones kept while the next are read (null until the first, and with no time). */
function useStatistics(projectId: string, time: { from: string | null; to: string | null } | null, unit: 'day' | 'week', revision: unknown): ProjectStatistics | null {
  const [result, setResult] = useState<{ projectId: string; statistics: ProjectStatistics } | null>(null);
  const from = time?.from ?? null, to = time?.to ?? null, asked = time !== null;
  useEffect(() => {
    if (!asked) return;
    let current = true;
    api.projectStatistics(projectId, from, to, unit).then(statistics => { if (current) setResult({ projectId, statistics }); }, () => undefined);
    return () => { current = false; };
  }, [projectId, asked, from, to, unit, revision]);
  return result?.projectId === projectId ? result.statistics : null;
}

/** A value that follows another once it has stayed the same a moment: the time in view, read once the roadmap stops. */
function useSettled<T>(value: T, key: string, wait = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setSettled(value), wait); return () => clearTimeout(timer); }, [key]);
  return settled;
}

const tokensOf = (figures: ProjectStatistics) => figures.models.reduce((sum, item) => sum + (item.tokens ?? 0), 0);
const everything = { from: null, to: null };

export function RoadmapSideStatistics({ shown, colour }: {
  shown: ShownTime | null;
  /** A model's colour, as the chart of the tokens shows it. */
  colour(model: string | null): string;
}) {
  const { projectId, revision, snapshot, open } = useWindow();
  const total = useStatistics(projectId, everything, 'week', revision);
  const time = useSettled(shown, shown ? shown.from + ':' + shown.to : '');
  const days = time ? daysBetween(time.from, time.to) : 0;
  const range = useMemo(() => time && { from: iso(time.from), to: iso(time.to) }, [time]);
  const statistics = useStatistics(projectId, range, days > 62 ? 'week' : 'day', revision);
  const titles = useMemo(() => new Map(snapshot.work.map(item => [item.id, item.title])), [snapshot.work]);

  // The roadmap shows all of its time: the totals would say the same again.
  const whole = !!time && time.from <= time.first && time.to >= time.now;
  const span = time ? shortDate(iso(time.from)) + (days > 1 ? ' – ' + shortDate(iso(time.to - 1)) : '') : '';

  const work = useMemo(() => {
    const sums = new Map<string, { id: string; tokens: number }>();
    for (const bucket of statistics?.buckets ?? []) for (const entry of bucket.work ?? []) {
      const sum = sums.get(entry.id) ?? { id: entry.id, tokens: 0 };
      sum.tokens += entry.tokens;
      sums.set(entry.id, sum);
    }
    return [...sums.values()].filter(entry => entry.tokens > 0).sort((a, b) => b.tokens - a.tokens);
  }, [statistics]);
  // The models, their efforts together, most tokens first.
  const models = useMemo(() => {
    const sums = new Map<string | null, number>();
    for (const item of statistics?.models ?? []) sums.set(item.model, (sums.get(item.model) ?? 0) + (item.tokens ?? 0));
    return [...sums].filter(([, tokens]) => tokens > 0).sort((a, b) => b[1] - a[1]);
  }, [statistics]);
  const shownWork = 6;

  return <div className="side-statistics">
    <VisuallyHidden render={<h1 />}>Statistics</VisuallyHidden>
    <h2 className="side-statistics-span" aria-live="polite">{span || 'Statistics'}{days > 1 && <span className="side-statistics-days"> · {plural(days, 'day')}</span>}</h2>

    {statistics && <dl className="side-statistics-figures" aria-label="The time in view">
      <div className="side-statistics-lead"><dt>tokens</dt><dd>{compactNumber(tokensOf(statistics))}</dd></div>
      <div><dt>agent time</dt><dd>{duration(statistics.current.agentMs)}</dd></div>
      <div><dt>{statistics.current.plansCompleted === 1 ? 'plan completed' : 'plans completed'}</dt><dd>{statistics.current.plansCompleted}</dd></div>
    </dl>}

    {statistics && <section className="side-statistics-section" aria-label="Work">
      <Text render={<h3 />} emphasis="muted">Work</Text>
      {work.length ? <ol className="side-statistics-rows">
        {work.slice(0, shownWork).map(entry => <li key={entry.id}>
          <Link href="#" underline={false} data-row-target className="side-statistics-name" onClick={event => { event.preventDefault(); open(workTarget(entry.id)); }}>{titles.get(entry.id) ?? entry.id}</Link>
          <span className="side-statistics-figure">{compactNumber(entry.tokens)}</span>
        </li>)}
        {work.length > shownWork && <li className="side-statistics-more">and {plural(work.length - shownWork, 'other')}</li>}
      </ol> : <p className="side-statistics-none">No agent worked in this time.</p>}
    </section>}

    {statistics && models.length > 0 && <section className="side-statistics-section" aria-label="Models">
      <Text render={<h3 />} emphasis="muted">Models</Text>
      <ol className="side-statistics-rows">
        {models.map(([model, tokens]) => <li key={model ?? ''}>
          <span className="side-statistics-name model-cell"><ModelSwatch colour={colour(model)} /><ModelName model={model} plain /></span>
          <span className="side-statistics-figure">{compactNumber(tokens)}</span>
        </li>)}
      </ol>
    </section>}

    {total && !whole && <section className="side-statistics-section side-statistics-total" aria-label="All time">
      <Text render={<h3 />} emphasis="muted">All time</Text>
      <p><span>{compactNumber(tokensOf(total))} tokens</span><span>{duration(total.current.agentMs)} agent time</span><span>{plural(total.current.plansCompleted, 'plan')} completed</span></p>
    </section>}
  </div>;
}
