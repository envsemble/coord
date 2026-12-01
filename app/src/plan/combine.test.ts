import test from 'node:test';
import assert from 'node:assert/strict';
import { activeFromTimeline, combineSessions, combineStatistics, combineTimelines, stageSpans, unionMs } from './combine.ts';
import type { WorkSession, WorkStatistics, WorkTimeline } from '../types.ts';

const stage = (agentMs: number) => ({ reports: 1, agentMs, tokens: 10, tokenKinds: null });
const statistics = (model: string, agentMs: number, effort: string, more: Partial<WorkStatistics> = {}): WorkStatistics => ({
  reports: 2, models: [{ model, reports: 2, sessions: 1, agentMs, tokens: 100, tokenKinds: null, efforts: [{ effort, agentMs, tokens: 100 }] }],
  primaryModel: model, primaryEffort: effort, tokens: 100, tokenKinds: null, agentMs, activeMs: agentMs, unmergedMs: 0, agents: [],
  measuredMs: agentMs, estimatedMs: 0, measuredReports: 2, stages: { planning: stage(0), implementation: stage(agentMs) },
  subagents: { count: 0, agentMs: 0 }, firstReport: '2026-11-21T10:00:00Z', lastReport: '2026-11-21T11:00:00Z', planRevisions: null, ...more,
});

test('the parts\' statistics add up, the primary model the one with most time across them', () => {
  const combined = combineStatistics([
    statistics('claude-fable-5-2', 30, 'high', { lastReport: '2026-12-01T09:00:00Z' }),
    null,
    statistics('claude-opus-5-5', 20, 'high'),
    statistics('claude-opus-5-5', 25, 'medium', { tokens: null, planRevisions: 3 }),
  ])!;
  assert.deepEqual([combined.agentMs, combined.tokens, combined.reports, combined.planRevisions], [75, 200, 6, 3]);
  assert.deepEqual([combined.primaryModel, combined.primaryEffort], ['claude-opus-5-5', 'medium']);
  assert.deepEqual(combined.models.map(model => [model.model, model.agentMs]), [['claude-opus-5-5', 45], ['claude-fable-5-2', 30]]);
  assert.equal(combined.lastReport, '2026-12-01T09:00:00Z');
  assert.equal(combined.stages.implementation.agentMs, 75);
  // One part's statistics are its own; none, none.
  const one = statistics('claude-opus-5-5', 5, 'low');
  assert.equal(combineStatistics([undefined, one]), one);
  assert.equal(combineStatistics([null]), null);
});

const lane = (session: string, subagent: string | null, working: [string, string][], waiting: [string, string][] = []) => ({ session, subagent, model: null, effort: null, working, waiting });
const at = (hour: number) => new Date(Date.UTC(2026, 11, 1, hour)).toISOString();

test('the parts\' timelines are one: a lane per session and subagent, subagents under their session, waits at once counted once', () => {
  const first: WorkTimeline = { plannedMs: 1, implementingMs: 1, waitedMs: 0, lanes: [lane('b', null, [[at(5), at(6)]], [[at(6), at(8)]]), lane('b', 'x', [[at(5), at(6)]])] };
  const second: WorkTimeline = { plannedMs: 1, implementingMs: 1, waitedMs: 0, lanes: [lane('a', null, [[at(1), at(2)]]), lane('b', null, [[at(3), at(4)]], [[at(7), at(9)]])] };
  const combined = combineTimelines([first, second], { plannedMs: 5, implementingMs: 6 });
  assert.deepEqual(combined.lanes.map(item => [item.session, item.subagent, item.working.length]), [['a', null, 1], ['b', null, 2], ['b', 'x', 1]]);
  assert.deepEqual(combined.lanes[1].working.map(([from]) => from), [at(3), at(5)]);
  assert.deepEqual([combined.plannedMs, combined.implementingMs, combined.waitedMs], [5, 6, 3 * 3_600_000]);
  // Agents at once count once: 1 + 1 + 1 hours of work, the subagent's beside its session's.
  assert.equal(activeFromTimeline(combined, 60_000), 3 * 3_600_000 + 60_000);
  // Each stretch keeps its part: session b worked on the second part, then the first.
  assert.deepEqual(combineTimelines([first, second], { plannedMs: 5, implementingMs: 6 }, false, ['one', 'two']).lanes[1].parts.working, ['two', 'one']);
  // One part's timeline keeps its figures, its lanes grouped: a session's subagents under it, whenever they began.
  const parallel: WorkTimeline = { plannedMs: 7, implementingMs: 8, waitedMs: 0, lanes: [lane('a', null, [[at(1), at(9)]]), lane('a', 'x', [[at(2), at(3)]]), lane('b', null, [[at(3), at(4)]]), lane('a', 'y', [[at(5), at(6)]])] };
  const one = combineTimelines([parallel], { plannedMs: null, implementingMs: null });
  assert.deepEqual([one.plannedMs, one.lanes.map(item => item.session + (item.subagent ?? ''))], [7, ['a', 'ax', 'ay', 'b']]);
  // The one timeline read of several parts takes their spans.
  assert.equal(combineTimelines([parallel], { plannedMs: 5, implementingMs: 6 }, false).plannedMs, 5);
  // Stretches one part reports twice are one; two parts' over the same time stay apart, each with its part.
  const twice = combineTimelines([second, { ...second, lanes: [lane('a', null, [[at(1), at(3)]])] }], { plannedMs: null, implementingMs: null });
  assert.deepEqual(twice.lanes[0].working, [[at(1), at(3)]]);
  const both = combineTimelines([second, { ...second, lanes: [lane('a', null, [[at(1), at(3)]])] }], { plannedMs: null, implementingMs: null }, false, ['one', 'two']);
  assert.deepEqual(both.lanes[0].parts.working, ['one', 'two']);
});

test('the parts were planned and implemented over the time any of them was, parts at once counted once', () => {
  const now = Date.parse(at(12));
  const spans = stageSpans([
    { created: at(0), accepted: at(2), completed: at(6), design: 'accepted' },
    { created: at(1), accepted: at(3), completed: null, design: 'accepted' },
    { created: at(10), accepted: null, completed: null, design: 'draft' },
  ] as never, now);
  // Planned 0–3 and, for the draft, 10 until now; implemented 2 until now.
  assert.deepEqual(spans, { plannedMs: 5 * 3_600_000, implementingMs: 10 * 3_600_000 });
  assert.equal(unionMs([]), 0);
});

test('a session that worked on several parts is listed once, its time added up, the latest first', () => {
  const session = (id: string, lastSeen: string, state: WorkSession['state'], agentMs: number) => ({ session: id, harness: 'claude-code', title: id, model: null, effort: null, state, startedAt: at(0), lastSeen, agentMs, folder: null, resume: null, message: null, now: null }) as WorkSession;
  const combined = combineSessions([[session('a', at(3), 'ended', 10), session('b', at(1), 'idle', 1)], [session('a', at(2), 'working', 5)]]);
  assert.deepEqual(combined.map(item => [item.session, item.state, item.agentMs]), [['a', 'working', 15], ['b', 'idle', 1]]);
});
