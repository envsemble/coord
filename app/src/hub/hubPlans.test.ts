import test from 'node:test';
import assert from 'node:assert/strict';
import { entryMatchesOnly, groupFacts, hubEntries, hubEntryGroups, hubGroups, hubItems, hubRowFacts, hubStatus, inState, lastChange, matchesOnly, noteParts, projectsOf } from './hubPlans.ts';
import { compactNumber, duration } from '../ui/format.ts';
import type { Project, ProjectSummary, ProjectWork } from '../types.ts';

const work = (id: string, state: ProjectWork['state'], change: Partial<ProjectWork> = {}): ProjectWork =>
  ({ id, title: 'Work ' + id, state, blocked: null, summary: null, tags: [], steps: null, updated: null, outcome: null, step: null, completed: null, statistics: null, ...change });
const project = (name: string, position: number, summary: Partial<ProjectSummary> | null, state: Project['state'] = 'active'): Project => ({
  id: 'f-' + String(position).repeat(32), name, path: '/home/me/.coord/planning/' + name.toLowerCase(), position, state, folders: [],
  summary: summary && { active: [], closed: [], updated: null, activity: [], now: '2026-10-15T10:05:00Z', ...summary },
});

const coord = project('Coord', 1, {
  active: [
    work('work-0021', 'implementing', { updated: '2026-10-10', steps: { done: 2, total: 5, planning: { done: 2, total: 2 } }, turn: { kind: 'your_turn', note: 'Merge example/shop#12', since: '2026-10-15T09:40:00Z' } }),
    work('work-0022', 'draft', { summary: 'A hub for every plan, so a plan is one click away.' }),
    work('work-0023', 'blocked', { updated: '2026-10-01', blocked: 'Waiting for the host' }),
    work('work-0024', 'implementing', { updated: '2026-10-14', turn: { kind: 'working', note: null, since: '2026-10-15T10:00:00Z' } }),
    work('work-0025', 'other'),
  ],
  closed: [work('work-0019', 'closed', { outcome: 'complete', updated: '2026-09-30' }), work('work-0018', 'closed', { outcome: 'superseded' })],
});
const harbor = project('Harbor', 2, { active: [work('work-0001', 'implementing', { updated: '2026-10-15' })] });
const archived = project('envUI', 3, { active: [work('work-0007', 'draft')] }, 'archived');
const unread = project('Broken', 4, null);
const projects = [coord, harbor, archived, unread];

test('the hub lists the plans of every active project, or of the project it is filtered to', () => {
  const all = hubItems(projects, null);
  assert.deepEqual(all.map(item => item.project.name + ' ' + item.work.id), [
    ...['work-0021', 'work-0022', 'work-0023', 'work-0024', 'work-0025', 'work-0019', 'work-0018'].map(id => 'Coord ' + id), 'Harbor work-0001',
  ], 'archived projects and projects whose folder could not be read list none');
  assert.deepEqual(all.filter(item => item.work.turn).map(item => item.work.id + ' ' + item.status.label), ['work-0021 Your turn', 'work-0024 Working']);
  assert.deepEqual(hubItems(projects, harbor.id).map(item => item.work.id), ['work-0001']);
  assert.deepEqual(hubItems(projects, archived.id).map(item => item.work.id), ['work-0007'], 'filtered to an archived project, it lists that project\'s plans');
  assert.deepEqual(hubItems([], null), []);
});

test('open plans are grouped by whose turn they are: the user\'s first, then worked on, waiting or blocked, and later; closed work on request', () => {
  const items = hubItems(projects, null);
  const groups = (state: Parameters<typeof hubGroups>[1]) => hubGroups(items, state).map(group => [group.label, group.items.map(item => item.work.id)]);
  assert.deepEqual(groups('open'), [
    ['Your turn', ['work-0021']],
    ['Working', ['work-0024']],
    ['Waiting', ['work-0023']],
    ['Later', ['work-0001', 'work-0025', 'work-0022']],
  ]);
  assert.deepEqual(groups('closed'), [['Closed', ['work-0019', 'work-0018']]]);
  assert.deepEqual(groups('all').map(([label]) => label), ['Your turn', 'Working', 'Waiting', 'Later', 'Closed']);
  // Every group the most recently changed first, the user's turn too.
  const turns = hubGroups([...items, { ...items[0], work: { ...items[0].work, id: 'work-0030', updated: '2026-10-01', statistics: null, turn: { kind: 'your_turn', note: 'Try it', since: '2026-10-01T09:00:00Z' } } }], 'open');
  assert.deepEqual(turns[0].items.map(item => item.work.id), ['work-0021', 'work-0030']);
  assert.equal(inState(items[0], 'all'), true);
  assert.deepEqual(hubGroups([], 'open'), []);
  // The filter menu's filters narrow the plans, each one that is on to those that match it.
  const kept = (only: Parameters<typeof matchesOnly>[1]) => items.filter(item => matchesOnly(item, only, Date.parse('2026-10-15T10:00:00Z'))).map(item => item.work.id);
  assert.deepEqual(kept(['your_turn']), ['work-0021']);
  assert.deepEqual(kept(['your_turn', 'blocked']), []);
  assert.equal(kept([]).length, items.length);
  const reported = (lastReport: string | null) => ({ ...items[0]!, work: work('work-0099', 'implementing', { updated: '2026-09-01', statistics: lastReport ? { lastReport } as ProjectWork['statistics'] : null }) });
  assert.equal(matchesOnly(reported('2026-10-14T09:00:00Z'), ['recent'], Date.parse('2026-10-15T10:00:00Z')), true);
  assert.equal(matchesOnly(reported(null), ['recent'], Date.parse('2026-10-15T10:00:00Z')), false);
});

test('each plan shows its status, whose turn it declares first, and closed work how it ended', () => {
  assert.deepEqual(['blocked', 'implementing', 'draft', 'other'].map(state => hubStatus(work('work-0001', state as ProjectWork['state'])).key), ['blocked', 'nostate', 'draft', 'ready']);
  assert.equal(hubStatus(work('work-0001', 'blocked', { turn: { kind: 'working', note: null, since: null } })).key, 'working');
  assert.equal(hubStatus(work('work-0001', 'draft', { turn: { kind: 'your_turn', note: 'Answer round 2', since: null } })).label, 'Your turn');
  assert.equal(hubStatus(work('work-0001', 'closed', { outcome: 'superseded' })).label, 'Superseded');
  assert.equal(hubStatus(work('work-0001', 'closed', { outcome: 'abandoned' })).label, 'Abandoned');
  assert.equal(hubStatus(work('work-0001', 'closed')).key, 'partial', 'closed work neither complete, superseded nor abandoned was partly done');
});

const statistics = (change: Partial<NonNullable<ProjectWork['statistics']>> = {}): NonNullable<ProjectWork['statistics']> => ({
  agentMs: 12_000_000, activeMs: 9_000_000, unmergedMs: 0, tokens: 1_234_567, primaryModel: 'claude-opus-5-5', primaryEffort: 'high', otherModels: 2,
  planning: { agentMs: 3_600_000, tokens: 200_000 }, implementation: { agentMs: 8_400_000, tokens: 1_034_567 },
  subagents: 4, lastReport: '2026-10-15T09:30:00Z', ...change,
});
const steps = { done: 3, total: 8, planning: { done: 3, total: 3 } };

test('work in progress shows its progress, the step being worked on, and what agents spent on it', () => {
  const working = { kind: 'working' as const, note: null, since: '2026-10-14T09:00:00Z' };
  const facts = hubRowFacts(work('work-0023', 'implementing', { steps, updated: '2026-10-14', step: { title: 'Build the hub', status: 'doing', phase: 'implementation' }, statistics: statistics(), turn: working }));
  assert.equal(facts.size, 'large');
  // The step worked on is in progress in the bar too.
  assert.deepEqual(facts.progress, { done: 3, doing: 1, total: 8, planning: { done: 3, doing: 0 }, text: '3 of 8' });
  assert.deepEqual(facts.step, { label: 'Now', title: 'Build the hub', phase: 'implementation' });
  assert.equal(facts.blocked, null);
  assert.deepEqual(facts.model, { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', provider: 'anthropic', effort: 'high', others: 2 });
  assert.deepEqual(facts.time, { total: duration(12_000_000), planning: duration(3_600_000), implementation: duration(8_400_000) });
  assert.equal(facts.time!.total, '3 h 20 min');
  assert.equal(facts.tokens, compactNumber(1_234_567) + ' tokens');
  assert.equal(facts.subagents, '4 subagents');
  assert.equal(facts.ended, null);
  // The last report is later than the plan's date, so it says when it changed.
  assert.equal(facts.changed, '2026-10-15T09:30:00Z');
  // The step to do next, in its phase; one subagent; no stage recorded.
  const next = hubRowFacts(work('work-0023', 'implementing', { steps, step: { title: 'Settle the design', status: 'todo', phase: 'planning' }, statistics: statistics({ subagents: 1, planning: { agentMs: 0, tokens: null }, implementation: { agentMs: 0, tokens: null } }), turn: working }));
  assert.deepEqual(next.step, { label: 'Next', title: 'Settle the design', phase: 'planning' });
  assert.deepEqual(next.progress, { done: 3, doing: 0, total: 8, planning: { done: 3, doing: 0 }, text: '3 of 8' });
  assert.equal(next.subagents, '1 subagent');
  assert.deepEqual(next.time, { total: '3 h 20 min', planning: null, implementation: null });
  // What its state is for says more than the step: it takes the step's place.
  const turn = hubRowFacts(work('work-0023', 'implementing', { steps, step: { title: 'Build the hub', status: 'doing', phase: 'implementation' }, turn: { kind: 'your_turn', note: 'Merge example/shop#12', since: null } }));
  assert.deepEqual([turn.size, turn.note, turn.step], ['large', 'Merge example/shop#12', null]);
  // A slate the user's turn is on is named beside the note; another state names none.
  const picker = { name: 'card-picker', path: 'active/0023/slates/card-picker' }, rates = { name: 'rates', path: 'active/0023/slates/rates' };
  const onSlate = hubRowFacts(work('work-0023', 'implementing', { slates: [picker, rates], turn: { kind: 'your_turn', note: 'Pick a layout', since: null, slate: 'card-picker' } }));
  assert.deepEqual([onSlate.slates.length, onSlate.asked], [2, picker]);
  assert.equal(hubRowFacts(work('work-0023', 'implementing', { slates: [picker], turn: { kind: 'working', note: 'Building it', since: null, slate: 'card-picker' } })).asked, null);
});

test('work that waits says since when its state stands; a note names its PRs and commits apart from its text', () => {
  const waiting = { kind: 'waiting' as const, note: 'CI on example/shop#12', since: '2026-10-14T09:00:00Z' };
  assert.equal(hubRowFacts(work('work-0023', 'implementing', { turn: waiting })).since, '2026-10-14T09:00:00Z');
  // Work agents are on has not waited, and blocked work whose plan declares no state does not say since when.
  assert.equal(hubRowFacts(work('work-0023', 'implementing', { turn: { ...waiting, kind: 'working' } })).since, null);
  assert.equal(hubRowFacts(work('work-0023', 'blocked', { blocked: 'Waiting for the host' })).since, null);
  const pull = { kind: 'pull', repository: 'example/shop', value: '12', line: null };
  assert.deepEqual(noteParts('Merge example/shop#12, then https://github.com/example/shop/pull/12.'),
    ['Merge ', { text: 'example/shop#12', input: pull }, ', then ', { text: 'https://github.com/example/shop/pull/12', input: pull }, '.']);
  assert.deepEqual(noteParts('example/shop@4ab195a fixed it'), [{ text: 'example/shop@4ab195a', input: { kind: 'commit', repository: 'example/shop', value: '4ab195a', line: null } }, ' fixed it']);
  // Files, other work items and a PR that names no repository stay text.
  assert.deepEqual(noteParts('Read app/src/hub/Hub.tsx:68 for work-0046 and #12'), ['Read app/src/hub/Hub.tsx:68 for work-0046 and #12']);
});

test('blocked work shows why in place of its step', () => {
  const facts = hubRowFacts(work('work-0023', 'blocked', { steps, blocked: 'Waiting for the host', step: { title: 'Build the hub', status: 'doing', phase: 'implementation' } }));
  assert.equal(facts.size, 'large');
  assert.equal(facts.blocked, 'Waiting for the host');
  assert.equal(facts.step, null);
  assert.equal(hubRowFacts(work('work-0023', 'blocked', { blocked: '  ' })).blocked, 'No reason given');
});

test('work without steps or statistics (as the host gives it before it has them) shows what it has', () => {
  const facts = hubRowFacts(work('work-0023', 'implementing', { updated: '2026-10-14' }));
  assert.deepEqual([facts.progress, facts.step, facts.model, facts.time, facts.tokens, facts.subagents, facts.changed], [null, null, null, null, null, null, '2026-10-14']);
  // An empty ledger draws no progress.
  assert.equal(hubRowFacts(work('work-0023', 'implementing', { steps: { done: 0, total: 0, planning: { done: 0, total: 0 } } })).progress, null);
});

test('drafts show their planning progress, other open work all its steps, and model, time and tokens when recorded', () => {
  const draft = hubRowFacts(work('work-0024', 'draft', { steps: { done: 1, total: 4, planning: { done: 1, total: 4 } }, step: { title: 'Settle the design', status: 'doing', phase: 'planning' }, statistics: statistics({ otherModels: 0, tokens: null }) }));
  assert.equal(draft.size, 'standard');
  assert.deepEqual(draft.progress, { done: 1, doing: 1, total: 4, planning: { done: 1, doing: 1 }, text: '1 of 4 planning' });
  // A smaller row: no step, no split of the time, no subagents.
  assert.deepEqual([draft.step, draft.subagents, draft.tokens], [null, null, null]);
  assert.deepEqual(draft.time, { total: '3 h 20 min', planning: null, implementation: null });
  assert.equal(draft.model!.others, 0);
  // A draft nobody has started (the host says so: work/started.ts): the step written as under way from its making is still to do.
  const untouched = hubRowFacts(work('work-0027', 'draft', { steps: { done: 0, total: 4, planning: { done: 0, total: 4 } }, step: { title: 'Understand the request', status: 'doing', phase: 'planning' }, started: false }));
  assert.deepEqual(untouched.progress, { done: 0, doing: 0, total: 4, planning: { done: 0, doing: 0 }, text: '0 of 4 planning' });
  // Work under way that says nobody's turn shows all its steps, not its planning ones.
  assert.equal(hubRowFacts(work('work-0026', 'implementing', { steps: { done: 9, total: 10, planning: { done: 4, total: 4 } } })).progress!.text, '9 of 10');
  // A draft without planning steps shows all its steps.
  assert.equal(hubRowFacts(work('work-0025', 'draft', { steps: { done: 0, total: 2, planning: { done: 0, total: 0 } } })).progress!.text, '0 of 2');
});

test('closed work shows how it ended, when, and its totals', () => {
  const facts = hubRowFacts(work('work-0019', 'closed', { outcome: 'superseded', completed: '2026-09-30', updated: '2026-09-30', steps, statistics: statistics({ lastReport: null }) }));
  assert.equal(facts.size, 'closed');
  assert.deepEqual(facts.ended, { label: 'Superseded', date: '2026-09-30' });
  assert.deepEqual([facts.time!.total, facts.tokens], ['3 h 20 min', compactNumber(1_234_567) + ' tokens']);
  assert.deepEqual([facts.progress, facts.model, facts.subagents], [null, null, null]);
  assert.deepEqual(hubRowFacts(work('work-0018', 'closed', { outcome: 'complete' })).ended, { label: 'Complete', date: null });
});

test('a plan last changed on its date, or at its last report when that is the same day or later', () => {
  assert.equal(lastChange(work('work-0001', 'draft', { updated: '2026-10-14' })), '2026-10-14');
  assert.equal(lastChange(work('work-0001', 'draft', { updated: '2026-10-14', statistics: statistics({ lastReport: '2026-10-14T08:00:00Z' }) })), '2026-10-14T08:00:00Z');
  assert.equal(lastChange(work('work-0001', 'draft', { updated: '2026-10-14', statistics: statistics({ lastReport: '2026-10-01T08:00:00Z' }) })), '2026-10-14');
  assert.equal(lastChange(work('work-0001', 'draft', { statistics: statistics({ lastReport: '2026-10-01T08:00:00Z' }) })), '2026-10-01T08:00:00Z');
  assert.equal(lastChange(work('work-0001', 'draft')), null);
});

test('a work item of several parts is one entry: a row for the whole and every part under it, in every project one of them is in', () => {
  const inHarbor = [{ projectId: harbor.id, project: 'harbor', projectName: harbor.name }];
  const steps = { done: 1, total: 3, planning: { done: 1, total: 1 } };
  const grouped = project('Grouped', 5, {
    active: [
      work('work-0005', 'implementing', { parts: ['work-0005-2', 'work-0005-3'], partOf: null, updated: '2026-10-01', steps, turn: { kind: 'working', note: 'Building', since: '2026-10-02T09:00:00Z' } }),
      work('work-0005-3', 'implementing', { partOf: 'work-0005', updated: '2026-10-12', steps, projects: inHarbor, turn: { kind: 'your_turn', note: 'Try it', since: '2026-10-12T09:00:00Z' } }),
      work('work-0008', 'draft'),
    ],
    closed: [work('work-0005-2', 'closed', { outcome: 'complete', partOf: 'work-0005' })],
  });
  // Every part is under its work item, the first included, in their numbers' order, closed ones too, and none on its own.
  const entries = hubEntries([grouped, harbor], null);
  assert.deepEqual(entries.map(entry => [entry.item.work.id, entry.parts.map(part => part.work.id)]), [['work-0005', ['work-0005', 'work-0005-2', 'work-0005-3']], ['work-0008', []], ['work-0001', []]]);
  // The row for the whole: its first part's title, whose turn it is as its most pressing part says
  // (without that part's note, which the part's own row says), and its parts' steps added up.
  const whole = entries[0].item;
  assert.deepEqual([whole.work.title, whole.status.key, whole.work.turn, whole.work.steps, whole.work.updated],
    ['Work work-0005', 'your_turn', { kind: 'your_turn', note: null, since: '2026-10-12T09:00:00Z' }, { done: 2, total: 6, planning: { done: 2, total: 2 } }, '2026-10-12']);
  assert.equal(hubRowFacts(whole.work, whole.status).note, null);
  // The work item is where its most pressing part is, once, and open while one of its parts is.
  assert.deepEqual(hubEntryGroups(entries, 'open').map(group => [group.label, group.entries.map(entry => entry.item.work.id)]), [['Your turn', ['work-0005']], ['Later', ['work-0001', 'work-0008']]]);
  assert.deepEqual(hubEntryGroups(entries, 'closed'), []);
  assert.deepEqual([groupFacts(entries[0]), groupFacts(entries[1])], [{ count: 3, turn: 1 }, null]);
  assert.equal(entryMatchesOnly(entries[0], ['your_turn'], Date.parse('2026-10-15T10:00:00Z')), true, 'a filter one of its parts matches keeps the work item');
  // A part is in the projects its plan lists, else in the one that keeps it; the whole is in all of
  // its parts'. A project's hub has the work items with a part in it, whole.
  assert.deepEqual([projectsOf(entries[0].parts[2]), projectsOf(entries[0].parts[0]), projectsOf(whole)], [[harbor.id], [grouped.id], [grouped.id, harbor.id]]);
  assert.deepEqual(hubEntries([grouped, harbor], harbor.id).map(entry => [entry.item.work.id, entry.parts.length]), [['work-0005', 3], ['work-0001', 0]]);
  assert.deepEqual(hubEntries([grouped, harbor], grouped.id).map(entry => entry.item.work.id), ['work-0005', 'work-0008']);
  // All of it closed, it is closed work, complete when every part is.
  const done = project('Done', 6, { closed: [work('work-0002', 'closed', { outcome: 'complete', parts: ['work-0002-2'], partOf: null }), work('work-0002-2', 'closed', { outcome: 'abandoned', partOf: 'work-0002' })] });
  assert.deepEqual(hubEntries([done], null).map(entry => [entry.item.work.state, entry.item.work.outcome, entry.item.status.key]), [['closed', 'complete', 'complete']]);
  // A part whose first part is not listed is an entry on its own.
  const alone = project('Alone', 7, { active: [work('work-0003-2', 'draft')] });
  assert.deepEqual(hubEntries([alone], null).map(entry => [entry.item.work.id, entry.parts.length]), [['work-0003-2', 0]]);
});
