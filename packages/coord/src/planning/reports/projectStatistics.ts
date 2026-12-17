// A project's statistics over a period (or several projects' together, for all plans), to look back
// on the work: agent time and the time at least one agent worked, by day or week and by model and
// reasoning effort; the plans completed and how long they took from acceptance; and the time work
// waited for the person.
// Time goes where it was worked, by the reports' working intervals; a report without intervals
// counts at its report time. Days and weeks begin at midnight in this computer's local time (a week
// on Monday). One pass over the projects' work and reports, kept until they or the plans change (and read again
// in the background once a minute old); each period then counts only what falls in it.
import type { HomeDatabase } from '../../home/database.ts';
import { projectSummary, type ProjectWork } from '../projects/projectSummary.ts';
import { workDates, workTimeline } from './workSessions.ts';
import { readRegistry } from '../registry/registry.ts';
import { mergeSpans, sessionGap, storedReports, type WorkReport } from './reports.ts';

export interface PeriodFigures { agentMs: number; activeMs: number; plansCompleted: number; medianImplementingMs: number | null; waitedMs: number }
/** A project to count: its row, its folder, and its ID, which statistics of several projects name each work item's project by. */
/** A project to count: `files` marks what of its planning folder was read (its plans and their dates), so a change reads them again. */
export interface StatisticsSource { projectRowId: number; root: string; projectId?: string; files?: string }
export interface StatisticsBucket { start: string; agents: { model: string | null; effort: string | null; agentMs: number }[]; activeMs: number; tokens: number; models: { model: string | null; tokens: number }[]; work: { id: string; project?: string; agentMs: number; tokens: number }[]; completed: { id: string; title: string }[] }
export interface ProjectStatisticsEntry {
  from: string | null; to: string; unit: 'day' | 'week';
  current: PeriodFigures; previous: PeriodFigures | null;
  buckets: StatisticsBucket[];
  models: { model: string | null; effort: string | null; agentMs: number; tokens: number | null }[];
}

/** Agent time worked in a stretch, by model and effort; `merge` says whether it joins the union (it has intervals). */
interface Piece { workId: string; start: number; end: number; agentMs: number; model: string | null; effort: string | null; merge: boolean }
interface Spend { workId: string; at: number; model: string | null; effort: string | null; tokens: number }

/** A model and effort's share of an agent's time in a report: its efforts where its log named them, else its models'. */
function shares(report: WorkReport, agent: string | null): { model: string | null; effort: string | null; part: number }[] {
  const measured = report.measured;
  const levels = (measured?.efforts ?? []).filter(level => level.agent === agent);
  const total = levels.reduce((sum, level) => sum + level.agentMs, 0);
  if (total > 0) return levels.map(level => ({ model: level.model, effort: level.effort, part: level.agentMs / total }));
  if (agent === null) {
    const models = (measured?.models ?? []).filter(item => item.agentMs > 0);
    const sum = models.reduce((all, item) => all + item.agentMs, 0);
    if (sum > 0 && !(measured?.subagents?.agents.length)) return models.map(item => ({ model: item.model, effort: null, part: item.agentMs / sum }));
  }
  const helper = measured?.subagents?.agents.find(item => item.id === agent);
  return [{ model: agent === null ? report.model : helper?.model ?? null, effort: null, part: 1 }];
}

/** Every report's time as pieces where it was worked, and its tokens at its report time, as summarizeReports counts them. */
function piecesOf(reports: Map<string, WorkReport[]>) {
  const pieces: Piece[] = [], spends: Spend[] = [];
  for (const [workId, list] of reports) {
    const last = new Map<string, number>();
    for (const report of [...list].sort((a, b) => a.at.localeCompare(b.at))) {
      const time = Date.parse(report.at), key = report.session ?? 'model:' + report.model;
      const previous = last.get(key) ?? null;
      last.set(key, time);
      const measured = report.measured;
      if (measured) {
        const since = Date.parse(measured.since);
        const from = previous !== null && previous > since ? previous : since;
        const share = previous === null || since >= previous ? 1 : time > since ? Math.max(0, time - previous) / (time - since) : 0;
        if (measured.intervals) {
          for (const interval of measured.intervals) {
            const start = Math.max(Date.parse(interval.start), from), end = Math.min(Date.parse(interval.end), time);
            if (end <= start) continue;
            for (const level of shares(report, interval.agent)) pieces.push({ workId, start, end, agentMs: (end - start) * level.part, model: level.model, effort: level.effort, merge: true });
          }
        } else {
          for (const level of shares(report, null)) pieces.push({ workId, start: time, end: time, agentMs: measured.agentMs * share * level.part, model: level.model, effort: level.effort, merge: false });
        }
        const levels = measured.efforts ?? [];
        if (levels.length) for (const level of levels) spends.push({ workId, at: time, model: level.model, effort: level.effort, tokens: level.tokens * share });
        else for (const item of measured.models) spends.push({ workId, at: time, model: item.model, effort: null, tokens: (item.input + item.cacheRead + item.cacheWrite + item.output) * share });
      } else if (previous !== null && time - previous <= sessionGap) {
        pieces.push({ workId, start: time, end: time, agentMs: time - previous, model: report.model, effort: null, merge: false });
      }
    }
  }
  return { pieces, spends };
}

/** Midnight of the day (or the week's Monday) that holds `time`, in local time. */
function bucketStart(time: number, unit: 'day' | 'week') {
  const date = new Date(time);
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (unit === 'week') day.setDate(day.getDate() - (day.getDay() + 6) % 7);
  return day.getTime();
}
function nextBucket(start: number, unit: 'day' | 'week') {
  const date = new Date(start);
  date.setDate(date.getDate() + (unit === 'week' ? 7 : 1));
  return date.getTime();
}
/** Local midnight of a plan's date (YYYY-MM-DD). */
const localDay = (day: string | null) => day && /^\d{4}-\d{2}-\d{2}/.test(day) ? new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))).getTime() : null;
/** The agent time of a piece that falls in [from, to): a stretch's part, or all of it at its moment. */
const within = (piece: Piece, from: number, to: number) => piece.end > piece.start
  ? piece.agentMs * Math.max(0, Math.min(piece.end, to) - Math.max(piece.start, from)) / (piece.end - piece.start)
  : piece.start >= from && piece.start < to ? piece.agentMs : 0;
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};

const cache = new Map<string, Promise<ProjectStatisticsEntry>>();

/**
 * The statistics of a project, or of several together (all plans), for [from, to) (from null: since
 * the first report or plan; to null: now), by day or week, with the period before it as long; kept
 * until the reports, waits or plans change, or for a minute when the period ends now.
 */
export function projectStatistics(database: HomeDatabase, sources: StatisticsSource[], period: { from: string | null; to: string | null; unit: 'day' | 'week' }, now = Date.now()): Promise<ProjectStatisticsEntry> {
  const ids = sources.map(source => source.projectRowId);
  const waits = database.db.prepare(`SELECT count(*) AS n, ifnull(max(id), 0) AS last, ifnull(max(ended_at), '') AS ended FROM session_wait WHERE project_id IN (${ids.map(() => '?').join(', ') || 'NULL'})`).get(...ids) as { n: number; last: number; ended: string };
  // The folders' reads too (a plan closed or accepted), and the projects' IDs: given them, the work is named by project (all plans'), not otherwise (a project's).
  const marks = [sources.map(source => source.projectRowId + ':' + source.root + ':' + (source.projectId ?? '') + ':' + (source.files ?? '')).join(','), database.reportsMark(), waits.n, waits.last, waits.ended].join('|');
  const key = [marks, period.from, period.to ?? Math.floor(now / 60_000), period.unit].join('|');
  const cached = cache.get(key);
  if (cached) return cached;
  if (cache.size >= 50) cache.delete(cache.keys().next().value!);
  const value = baseOf(database, sources, marks, now).then(base => compute(base, sources, period, now));
  cache.set(key, value);
  value.catch(() => cache.delete(key));
  return value;
}

/** A work item of one of the projects, by a key unique among them all. */
interface Item extends ProjectWork { key: string; source: StatisticsSource }
/**
 * What every period of the projects is counted from: their work and its dates, the reports' pieces of
 * time (by their starts) and tokens (by their times), the longest piece, and the time work waited.
 */
interface Base { work: Item[]; dates: Map<string, { accepted: string | null }>; pieces: Piece[]; spends: Spend[]; longest: number; allWaits: [number, number][] }
const bases = new Map<string, { at: number; value: Promise<Base>; fresh: boolean }>();

/**
 * The projects' base, kept while their reports, waits and plans stay the same: past a minute it is read
 * again in the background (what is current, such as a wait going on now, moves on), the kept one
 * answering meanwhile.
 */
function baseOf(database: HomeDatabase, sources: StatisticsSource[], marks: string, now: number): Promise<Base> {
  const kept = bases.get(marks);
  if (kept && now - kept.at >= 60_000 && kept.fresh) {
    kept.fresh = false;
    const next = readBase(database, sources, now);
    next.then(() => bases.set(marks, { at: now, value: next, fresh: true }), () => { kept.fresh = true; });
  }
  if (kept) return kept.value;
  if (bases.size >= 8) bases.delete(bases.keys().next().value!);
  const value = readBase(database, sources, now);
  bases.set(marks, { at: now, value, fresh: true });
  value.catch(() => bases.delete(marks));
  return value;
}

async function readBase(database: HomeDatabase, sources: StatisticsSource[], now: number): Promise<Base> {
  const reports = new Map<string, WorkReport[]>();
  const work: Item[] = [];
  for (const source of sources) {
    const own = storedReports(database, source.projectRowId);
    const summary = await projectSummary(source.root, { reports: own });
    for (const [workId, list] of own) reports.set(source.projectRowId + '\0' + workId, list);
    for (const item of [...summary.active, ...summary.closed]) work.push({ ...item, key: source.projectRowId + '\0' + item.id, source });
  }
  const { pieces, spends } = piecesOf(reports);
  pieces.sort((a, b) => a.start - b.start);
  spends.sort((a, b) => a.at - b.at);
  // Each plan's dates, each folder's registry read once; and the timeline of each plan that waited for the person, for its waits.
  const registries = new Map(sources.map(source => [source.root, readRegistry(source.root).catch(() => null)]));
  const dates = new Map(await Promise.all(work.map(async item => [item.key, await workDates(item.source.root, item.id, registries.get(item.source.root))] as const)));
  const ids = sources.map(source => source.projectRowId);
  const waited = new Set((database.db.prepare(`SELECT DISTINCT project_id, work_id FROM session_wait WHERE project_id IN (${ids.map(() => '?').join(', ') || 'NULL'})`).all(...ids) as { project_id: number; work_id: string }[]).map(row => row.project_id + '\0' + row.work_id));
  const timelines = work.filter(item => waited.has(item.key)).map(item => workTimeline(database, item.source.projectRowId, item.id, dates.get(item.key)!, now, reports.get(item.key) ?? []));
  const allWaits = mergeSpans(timelines.flatMap(timeline => timeline.lanes.flatMap(lane => lane.waiting.map(([start, end]): [number, number] => [Date.parse(start), Date.parse(end)]))));
  return { work, dates, pieces, spends, longest: pieces.reduce((most, piece) => Math.max(most, piece.end - piece.start), 0), allWaits };
}

/** The first index of a sorted list whose value is at least `value`. */
function lowerBound<T>(list: T[], value: number, of: (item: T) => number) {
  let low = 0, high = list.length;
  while (low < high) { const middle = (low + high) >> 1; if (of(list[middle]) < value) low = middle + 1; else high = middle; }
  return low;
}

function compute({ work, dates, pieces, spends, longest, allWaits }: Base, sources: StatisticsSource[], period: { from: string | null; to: string | null; unit: 'day' | 'week' }, now: number): ProjectStatisticsEntry {
  // The pieces that may fall in [start, end): those starting before its end, no longer ago than the longest piece.
  const piecesIn = (start: number, end: number) => pieces.slice(lowerBound(pieces, start - longest, piece => piece.start), lowerBound(pieces, end, piece => piece.start));
  const spendsIn = (start: number, end: number) => spends.slice(lowerBound(spends, start, spend => spend.at), lowerBound(spends, end, spend => spend.at));
  const projectOf = new Map(sources.map(source => [String(source.projectRowId), source.projectId]));
  const to = period.to ? Date.parse(period.to) : now;
  const firstPlan = Math.min(...work.map(item => localDay(item.completed) ?? Infinity));
  const first = Math.min(pieces[0]?.start ?? Infinity, spends[0]?.at ?? Infinity, firstPlan);
  const from = period.from ? Date.parse(period.from) : Number.isFinite(first) ? first : to;
  const clipped = (spans: [number, number][], start: number, end: number) => spans.reduce((total, [a, b]) => total + Math.max(0, Math.min(b, end) - Math.max(a, start)), 0);
  const completedIn = (start: number, end: number) => work.filter(item => { const day = localDay(item.completed); return day !== null && day >= start && day < end; });
  const figures = (start: number, end: number): PeriodFigures => {
    const inside = piecesIn(start, end).filter(piece => within(piece, start, end) > 0);
    const union = mergeSpans(inside.filter(piece => piece.merge).map((piece): [number, number] => [Math.max(piece.start, start), Math.min(piece.end, end)]));
    const completed = completedIn(start, end);
    return {
      agentMs: Math.round(inside.reduce((total, piece) => total + within(piece, start, end), 0)),
      activeMs: Math.round(union.reduce((total, [a, b]) => total + b - a, 0) + inside.filter(piece => !piece.merge).reduce((total, piece) => total + piece.agentMs, 0)),
      plansCompleted: completed.length,
      medianImplementingMs: median(completed.flatMap(item => { const accepted = localDay(dates.get(item.key)?.accepted ?? null), done = localDay(item.completed); return accepted !== null && done !== null ? [done - accepted] : []; })),
      waitedMs: clipped(allWaits, start, end),
    };
  };
  // The buckets, from the one holding the period's start; at most a thousand.
  const buckets: StatisticsBucket[] = [];
  for (let start = bucketStart(from, period.unit); start < to && buckets.length < 1000; start = nextBucket(start, period.unit)) {
    const end = Math.min(nextBucket(start, period.unit), to), begin = Math.max(start, from);
    const byLevel = new Map<string, { model: string | null; effort: string | null; agentMs: number }>();
    // Each work item's share of the bucket, by its ID (its project's row before it, for all plans').
    const byWork = new Map<string, { id: string; project?: string; agentMs: number; tokens: number }>();
    const workEntry = (key: string) => {
      let entry = byWork.get(key);
      if (!entry) {
        const split = key.indexOf('\0'), project = projectOf.get(key.slice(0, split));
        byWork.set(key, entry = { id: key.slice(split + 1), ...(project ? { project } : {}), agentMs: 0, tokens: 0 });
      }
      return entry;
    };
    let tokens = 0;
    const byModel = new Map<string | null, number>();
    for (const spend of spendsIn(begin, end)) { tokens += spend.tokens; workEntry(spend.workId).tokens += spend.tokens; byModel.set(spend.model, (byModel.get(spend.model) ?? 0) + spend.tokens); }
    for (const piece of piecesIn(begin, end)) {
      const agentMs = within(piece, begin, end);
      if (agentMs <= 0) continue;
      workEntry(piece.workId).agentMs += agentMs;
      const levelKey = (piece.model ?? '') + '\0' + (piece.effort ?? '');
      const entry = byLevel.get(levelKey) ?? { model: piece.model, effort: piece.effort, agentMs: 0 };
      entry.agentMs += agentMs;
      byLevel.set(levelKey, entry);
    }
    const figure = figures(begin, end);
    buckets.push({
      start: new Date(start).toISOString(),
      agents: [...byLevel.values()].map(entry => ({ ...entry, agentMs: Math.round(entry.agentMs) })).filter(entry => entry.agentMs > 0).sort((a, b) => b.agentMs - a.agentMs),
      activeMs: figure.activeMs,
      tokens: Math.round(tokens),
      models: [...byModel].map(([model, sum]) => ({ model, tokens: Math.round(sum) })).filter(entry => entry.tokens > 0).sort((a, b) => b.tokens - a.tokens),
      work: [...byWork.values()].map(entry => ({ ...entry, agentMs: Math.round(entry.agentMs), tokens: Math.round(entry.tokens) })).sort((a, b) => b.tokens - a.tokens || b.agentMs - a.agentMs),
      completed: completedIn(begin, end).map(item => ({ id: item.id, title: item.title })),
    });
  }
  // Agent time and tokens by model and effort in the period.
  const levels = new Map<string, { model: string | null; effort: string | null; agentMs: number; tokens: number | null }>();
  const level = (model: string | null, effort: string | null) => {
    const levelKey = (model ?? '') + '\0' + (effort ?? '');
    let entry = levels.get(levelKey);
    if (!entry) levels.set(levelKey, entry = { model, effort, agentMs: 0, tokens: null });
    return entry;
  };
  for (const piece of piecesIn(from, to)) { const agentMs = within(piece, from, to); if (agentMs > 0) level(piece.model, piece.effort).agentMs += agentMs; }
  for (const spend of spendsIn(from, to)) { const entry = level(spend.model, spend.effort); entry.tokens = (entry.tokens ?? 0) + spend.tokens; }
  const length = to - from;
  return {
    from: period.from ? new Date(from).toISOString() : null, to: new Date(to).toISOString(), unit: period.unit,
    current: figures(from, to), previous: period.from ? figures(from - length, from) : null,
    buckets,
    models: [...levels.values()].map(entry => ({ ...entry, agentMs: Math.round(entry.agentMs), tokens: entry.tokens === null ? null : Math.round(entry.tokens) }))
      .filter(entry => entry.agentMs > 0 || (entry.tokens ?? 0) > 0).sort((a, b) => b.agentMs - a.agentMs || (b.tokens ?? 0) - (a.tokens ?? 0)),
  };
}
