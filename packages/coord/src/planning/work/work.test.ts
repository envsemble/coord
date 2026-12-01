// The work tools: creating, accepting, starting and closing work and changing its steps, and coord
// check. Finding a folder's planning folders is in work.slow.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { validatePlanning } from '../check/check.ts';
import { checkPaths, fileCheckers } from '../check/checkPaths.ts';
import { remoteRepository } from '../references/remotes.ts';
import { acceptWork, addSteps, archiveWork, proposeSteps, projectTags, searchWork, tagWork, closeWork, createWork, setContinues, planningLedger, removeStep, renameStep, reopenWork, setState, setStepStatus, startWork, updateWork, WorkError, workStatus } from './work.ts';
import { git, plan, planningFolder, read, temporary, today, write } from '../testing.ts';

const errorsOf = (root: string) => validatePlanning(root).errors;
/** Project names compare case-insensitively where the file system does (handoffs.ts). */
const caseless = process.platform === 'win32' || process.platform === 'darwin';

test('a work item is created under the next unused number, registered, and valid', async t => {
  const root = planningFolder(temporary(t));
  const before = read(root, 'planning.json');
  const created = await createWork(root, { title: 'Säve the "cart"' }, today);
  assert.equal(created.workId, 'work-0004', 'numbers taken by registered work and unregistered folders are skipped');
  assert.equal(created.path, 'active/0004-save-the-cart');
  assert.deepEqual([created.designStatus, created.implementationStatus, created.created, created.updated, created.ledger, created.progress], ['none', 'in_progress', '2026-10-14', '2026-10-14', 'active/0004-save-the-cart/ledger.md', 'No steps agreed yet']);
  assert.deepEqual(created.changed, ['active/0004-save-the-cart/plan.md', 'active/0004-save-the-cart/ledger.md', 'planning.json']);
  assert.ok(read(root, 'planning.json').startsWith(before.slice(0, before.lastIndexOf('}\n  ]'))), 'the registry is extended, not rewritten');
  assert.deepEqual(JSON.parse(read(root, 'planning.json')).work_items.at(-1), { id: 'work-0004', path: 'active/0004-save-the-cart', current_plan: 'active/0004-save-the-cart/plan.md' });
  assert.match(read(root, created.plan), /^schema_version: 2$/m);
  // New work is being worked on by whoever made it, from the moment it was made.
  assert.equal(created.state?.kind, 'working');
  assert.match(read(root, created.plan), /^state: working\nstate_note: null\nstate_since: "\d{4}-\d{2}-\d{2}T[^"]+"$/m);
  assert.match(read(root, created.plan), /^title: "Säve the \\"cart\\""$/m);
  assert.deepEqual(errorsOf(root), []);
  const slugged = await createWork(root, { title: 'Other', slug: 'custom-name' }, today);
  assert.equal(slugged.path, 'active/0005-custom-name');
  // The work it continues goes into its header; work_update replaces it, and only work items are taken.
  // Each reference is written as it resolves, once: bare in its own project, whatever spelling named it.
  const continuing = await createWork(root, { title: 'Next', summary: 'The next phase.', continues: ['work-0004', (caseless ? path.basename(root).toUpperCase() : path.basename(root)) + ':work-0004'] }, today);
  assert.ok(read(root, continuing.plan).includes('\ncontinues: ["work-0004"]\n'));
  // A block list is replaced whole, across its comments and blank lines.
  write(path.join(root, continuing.plan), read(root, continuing.plan).replace('continues: ["work-0004"]', 'continues:\n  # moved here\n  - work-0004\n\n  - work-0002'));
  assert.deepEqual((await setContinues(root, continuing.workId, ['work-0005'], today)).continues, ['work-0005']);
  assert.ok(read(root, continuing.plan).includes('\ncontinues: ["work-0005"]\nstate: working\n'));
  for (const continues of [['work-9999'], ['nope'], [continuing.workId]]) await assert.rejects(setContinues(root, continuing.workId, continues, today), WorkError);
  // A handoff back to work that continues it would be a loop.
  await assert.rejects(setContinues(root, 'work-0005', [continuing.workId], today), /a loop/);
  await setContinues(root, continuing.workId, [], today);
  assert.ok(read(root, continuing.plan).includes('\ncontinues: []\n'));
  // Parts: new work with partOf is its work item's next part, whichever part names the work item. A
  // number alone, or with the 1 written out, names the first part. Work that exists joins a work
  // item as its next part, and its old ID names it from then on; that number is never given again.
  const part = await createWork(root, { title: 'First part', summary: 'A part.', partOf: 'work-0004' }, today);
  assert.deepEqual([part.workId, part.path, part.partOf, part.parts], ['work-0004-2', 'active/0004-2-first-part', 'work-0004', ['work-0004', 'work-0004-2']]);
  assert.equal((await createWork(root, { title: 'Third', partOf: 'work-0004-2' }, today)).workId, 'work-0004-3');
  assert.equal((await workStatus(root, 'work-0004-1')).workId, 'work-0004');
  const joined = await updateWork(root, 'work-0005', { partOf: 'work-0004-1' }, today) as Awaited<ReturnType<typeof updateWork>> & { formerly?: string };
  assert.deepEqual([joined.workId, joined.formerly, joined.path], ['work-0004-4', 'work-0005', 'active/0005-custom-name']);
  assert.equal((await workStatus(root, 'work-0005')).workId, 'work-0004-4', 'the former ID still names it');
  assert.deepEqual(JSON.parse(read(root, 'planning.json')).former_ids, { 'work-0005': 'work-0004-4' });
  assert.match(read(root, 'active/0005-custom-name/plan.md'), /^id: work-0004-4$/m);
  assert.match(read(root, 'active/0005-custom-name/ledger.md'), /^work_id: work-0004-4$/m);
  assert.deepEqual(errorsOf(root), []);
  await assert.rejects(updateWork(root, 'work-0004-2', { partOf: 'work-0001' }, today), /one of several parts/);
  await assert.rejects(updateWork(root, 'work-0004-3', { partOf: 'work-0004' }, today), /a part of work-0004 already/);
  await assert.rejects(createWork(root, { title: 'Elsewhere', partOf: path.basename(root) + ':work-0004' }, today), /not a work item of this project/);
  assert.equal((await createWork(root, { title: 'After', summary: 'Numbered after every former ID.' }, today)).workId, 'work-0007');
  // A summary goes into the header under the title; without one, the check asks for it.
  const summarized = await createWork(root, { title: 'Refunds', summary: ' Refunds to the card: "partial" ones too. Not started. ' }, today);
  assert.equal(summarized.summary, 'Refunds to the card: "partial" ones too. Not started.');
  assert.match(read(root, summarized.plan), /^title: "Refunds"\nsummary: "Refunds to the card: \\"partial\\" ones too\. Not started\."\ncreated: "2026-10-14"$/m);
  assert.equal(created.summary, null);
  assert.deepEqual(validatePlanning(root).warnings.filter(warning => warning.includes('no summary')).map(warning => warning.split(':')[0]),
    ['active/0001-existing/plan.md', 'active/0002-other/plan.md', 'active/0004-save-the-cart/plan.md', 'active/0005-custom-name/plan.md', 'active/0004-3-third/plan.md']);
  await assert.rejects(createWork(root, { title: 'X', summary: 'One.\nTwo.' }, today), /The summary must be one line/);
  for (const [request, message] of [
    [{ title: '' }, /title must be nonempty/],
    [{ title: 'Two\nlines' }, /one line/],
    [{ title: 'X', slug: 'Bad Slug' }, /slug/],
  ] as const) await assert.rejects(createWork(root, request as never, today), message);
});

test('work with no planning stage starts on its own steps, has nothing to accept, and closes as complete once they are done', async t => {
  const root = planningFolder(temporary(t));
  const created = await createWork(root, { title: 'Release 0.9.0', summary: 'Publish 0.9.0.', steps: ['Bump the version', 'Publish'] }, today);
  assert.deepEqual([created.designStatus, created.implementationStatus, created.acceptedAt, created.state?.kind, created.progress], ['none', 'in_progress', null, 'working', '0 of 2 steps done · 2 left']);
  assert.deepEqual(created.steps, [{ title: 'Bump the version', status: 'doing' }, { title: 'Publish', status: 'todo' }]);
  assert.deepEqual(errorsOf(root), []);
  await assert.rejects(acceptWork(root, created.workId, today), /no design to accept/);
  await assert.rejects(startWork(root, created.workId, { steps: ['More'] }, today), /no planning stage/);
  assert.deepEqual((await addSteps(root, created.workId, ['Announce'], today)).steps.at(-1), { title: 'Announce', status: 'todo' });
  await assert.rejects(closeWork(root, created.workId, today), /cannot close while items are open/);
  for (const step of ['Bump the version', 'Publish', 'Announce']) await setStepStatus(root, created.workId, step, 'done', today);
  const closed = await closeWork(root, created.workId, today);
  assert.deepEqual([closed.location, closed.implementationStatus, closed.designStatus, closed.state], ['archive', 'complete', 'none', null]);
  // Abandoned and reopened, it again has no design.
  const idea = await createWork(root, { title: 'An idea' }, today);
  await archiveWork(root, idea.workId, { disposition: 'abandoned', reason: 'Not now.' }, today);
  assert.equal((await reopenWork(root, idea.workId, { steps: ['Try it'] }, today)).designStatus, 'none');
  // A draft abandoned, its planning steps gone, is still a draft: it is not reopened as work with no design.
  const draft = await createWork(root, { title: 'A design', planning: true }, today);
  for (const step of ['Understand the request', 'Settle the design', 'Write the plan', 'Accepted']) await removeStep(root, draft.workId, step, today);
  await archiveWork(root, draft.workId, { disposition: 'abandoned', reason: 'Not now.' }, today);
  await assert.rejects(reopenWork(root, draft.workId, { steps: ['Try it'] }, today), /accept it before reopening/);
  // So is an older abandoned draft whose implementation status is unknown.
  const older = await archiveWork(root, (await createWork(root, { title: 'An older design', planning: true }, today)).workId, { disposition: 'abandoned', reason: 'Not now.' }, today);
  const file = path.join(root, older.path, 'plan.md');
  writeFileSync(file, read(root, path.join(older.path, 'plan.md')).replace('implementation_status: not_started', 'implementation_status: unknown'));
  await assert.rejects(reopenWork(root, older.workId, { steps: ['Try it'] }, today), /accept it before reopening/);
  assert.deepEqual(errorsOf(root), []);
});

test('work with a planning stage has its planning steps from the start: added to while designing, done on acceptance, followed by the implementation\'s', async t => {
  const root = planningFolder(temporary(t));
  const created = await createWork(root, { title: 'Refunds', summary: 'Refunds to the card.', planning: true }, today);
  assert.deepEqual([created.designStatus, created.implementationStatus, created.state?.kind], ['draft', 'not_started', 'planning']);
  const ledger = () => read(root, 'active/0004-refunds/ledger.md');
  const planning = (status: string) => (title: string) => ({ title, status, phase: 'planning' });
  assert.deepEqual(created.steps, [planning('doing')('Understand the request'), ...['Settle the design', 'Write the plan', 'Accepted'].map(planning('todo'))]);
  assert.match(ledger(), /^---\nschema_version: 2\nkind: ledger\nwork_id: work-0004\nupdated: "2026-10-14"\nblocked: null\nsteps:\n  - title: "Understand the request"\n    status: doing\n    phase: planning\n/);
  assert.deepEqual(errorsOf(root), []);
  // While designing, steps are planning steps (after the others); agents rename and remove them to fit the work.
  await setStepStatus(root, 'work-0004', 'Understand the request', 'done', today);
  await renameStep(root, 'work-0004', 'Settle the design', 'Settle the refund rules', today);
  await removeStep(root, 'work-0004', 'Write the plan', today);
  const added = await addSteps(root, 'work-0004', ['Ask finance'], today);
  assert.deepEqual(added.steps.map(step => [step.title, step.status, step.phase]), [['Understand the request', 'done', 'planning'], ['Settle the refund rules', 'todo', 'planning'], ['Accepted', 'todo', 'planning'], ['Ask finance', 'todo', 'planning']]);
  await assert.rejects(closeWork(root, 'work-0004', today), /only accepted work/);
  // Accepting marks every planning step done; starting appends the implementation steps.
  const accepted = await acceptWork(root, 'work-0004', today);
  assert.deepEqual([accepted.progress, accepted.changed], ['All 4 steps done', ['active/0004-refunds/plan.md', 'active/0004-refunds/ledger.md']]);
  git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'Plan');
  await assert.rejects(startWork(root, 'work-0004', { steps: ['Accepted'] }, today), /already has these steps: Accepted/);
  const started = await startWork(root, 'work-0004', { steps: ['Build', 'Ship'] }, today);
  assert.deepEqual(started.steps.map(step => [step.title, step.status, step.phase]), [['Understand the request', 'done', 'planning'], ['Settle the refund rules', 'done', 'planning'], ['Accepted', 'done', 'planning'], ['Ask finance', 'done', 'planning'], ['Build', 'todo', undefined], ['Ship', 'todo', undefined]]);
  assert.deepEqual([started.implementationStatus, started.progress, started.warnings], ['in_progress', '4 of 6 steps done · 2 left', []]);
  assert.match(ledger(), /\n  - title: "Ship"\n    status: todo\n---\n$/, 'the ledger is only its header: no prose');
  await assert.rejects(startWork(root, 'work-0004', { steps: ['Again'] }, today), /implementation has started already; add steps with step add/);
  // From then on, added steps are implementation steps; closing needs every step done.
  assert.deepEqual((await addSteps(root, 'work-0004', ['Announce'], today)).steps.at(-1), { title: 'Announce', status: 'todo' });
  await assert.rejects(closeWork(root, 'work-0004', today), /cannot close while items are open/);
  for (const step of ['Build', 'Ship', 'Announce']) await setStepStatus(root, 'work-0004', step, 'done', today);
  assert.equal((await closeWork(root, 'work-0004', today)).location, 'archive');
  assert.deepEqual(errorsOf(root), []);
});

test('a plan proposes its steps while designed, outside the progress; starting adopts or replaces them', async t => {
  const root = planningFolder(temporary(t));
  // Steps given with a planning stage are proposed from the start.
  const [first, second] = [await createWork(root, { title: 'Refunds', summary: 'Refunds.', planning: true }, today), await createWork(root, { title: 'Invoices', summary: 'Invoices.', planning: true, steps: ['Draft'] }, today)];
  const shape = (steps: { title: string; status: string; phase?: string }[]) => steps.filter(step => step.phase !== 'planning').map(step => [step.title, step.status, step.phase]);
  await proposeSteps(root, first.workId, ['Old idea'], today);
  // Each proposal replaces the last, after the planning steps; it adds nothing to the progress.
  const proposed = await proposeSteps(root, first.workId, ['Build', 'Ship'], today);
  assert.deepEqual([shape(proposed.steps), proposed.progress], [[['Build', 'todo', 'proposed'], ['Ship', 'todo', 'proposed']], '0 of 4 steps done · 4 left']);
  await assert.rejects(proposeSteps(root, first.workId, ['Accepted'], today), /already has these steps: Accepted/);
  await assert.rejects(setStepStatus(root, first.workId, 'Build', 'doing', today), /only proposed/);
  assert.deepEqual(errorsOf(root), []);
  for (const work of [first, second]) await acceptWork(root, work.workId, today);
  git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'Plans');
  // Without steps, starting adopts the proposed ones; with steps, they replace them.
  assert.deepEqual(shape((await startWork(root, first.workId, {}, today)).steps), [['Build', 'todo', undefined], ['Ship', 'todo', undefined]]);
  assert.deepEqual(shape((await startWork(root, second.workId, { steps: ['Send'] }, today)).steps), [['Send', 'todo', undefined]]);
  await assert.rejects(proposeSteps(root, first.workId, ['Later'], today), /implementation has started/);
  assert.deepEqual(errorsOf(root), []);
});

test('work is tagged, its tags written well formed and counted, and found by tags and words', async t => {
  const root = planningFolder(temporary(t));
  const refunds = await createWork(root, { title: 'Refunds', summary: 'Refunds to the card.', tags: ['0.8.0', 'Payments'] }, today);
  assert.deepEqual(refunds.tags, ['0.8.0', 'payments']);
  assert.ok(read(root, refunds.plan).includes('\ntags: ["0.8.0", "payments"]\n'));
  const invoices = await createWork(root, { title: 'Invoices', summary: 'Invoices by mail.' }, today);
  // Adding normalises and keeps each tag once; removing one it lacks changes nothing.
  const tagged = await tagWork(root, invoices.workId, { add: ['Tag Search', '0.8.0', '0.8.0'], remove: ['nothing'] }, today);
  assert.deepEqual([tagged.tags, tagged.projectTags], [['tag-search', '0.8.0'], { '0.8.0': 2, payments: 1, 'tag-search': 1 }]);
  assert.deepEqual((await tagWork(root, invoices.workId, { remove: ['tag-search'] }, today)).tags, ['0.8.0']);
  assert.deepEqual((await tagWork(root, invoices.workId, { add: ['0.8.0'], remove: ['nothing'] }, { today: '2026-10-20' })).changed, [], 'nothing to change writes nothing');
  await assert.rejects(tagWork(root, invoices.workId, { add: ['!!'] }, today), /Not tags: "!!"/);
  // work_update checks every change before writing any: a refused one leaves the tags as they were.
  await assert.rejects(updateWork(root, invoices.workId, { addTags: ['refused'], continues: ['work-9999'] }, today), /names no work item/);
  assert.deepEqual((await workStatus(root, invoices.workId)).tags, ['0.8.0']);
  assert.deepEqual(await projectTags(root), { '0.8.0': 2, payments: 1 });
  assert.deepEqual(errorsOf(root), []);
  // Found by every tag given and every word, active and archived alike.
  const ids = async (request: Parameters<typeof searchWork>[1]) => (await searchWork(root, request)).map(item => item.workId);
  assert.deepEqual(await ids({ tags: ['0.8.0'] }), [invoices.workId, refunds.workId]);
  assert.deepEqual(await ids({ tags: ['0.8.0', 'payments'] }), [refunds.workId]);
  assert.deepEqual(await ids({ query: 'card', tags: ['0.8.0'] }), [refunds.workId]);
  assert.deepEqual(await ids({ tags: ['0.8'] }), [], 'a tag matches exactly');
  assert.deepEqual(await ids({ tags: ['0.8.0'], status: 'closed' }), []);
  // A hand-written tag that is not well formed is an error.
  write(path.join(root, refunds.plan), read(root, refunds.plan).replace('"payments"', '"Payments"'));
  assert.match(errorsOf(root).join('\n'), /tags must be a list of tags/);
});

test('work in progress or partly done whose ledger has no implementation steps starts once', async t => {
  const root = planningFolder(temporary(t));
  const accepted = { design_status: 'accepted', accepted_at: '"2026-10-02"' };
  // A plan in progress whose ledger has no steps gets them when it starts.
  writeFileSync(path.join(root, 'active/0001-existing/plan.md'), plan('work-0001', { ...accepted, implementation_status: 'in_progress' }));
  git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'Plans');
  const started = await startWork(root, 'work-0001', { steps: ['Build'] }, today);
  assert.deepEqual([started.ledger, started.steps], ['active/0001-existing/ledger.md', [{ title: 'Build', status: 'todo' }]]);
  await assert.rejects(startWork(root, 'work-0001', { steps: ['Again'] }, today), /implementation has started already/);
  // Partly done work whose ledger has only its planning steps starts once.
  writeFileSync(path.join(root, 'active/0002-other/plan.md'), plan('work-0002', { ...accepted, implementation_status: 'partial' }));
  write(path.join(root, 'active/0002-other/ledger.md'), planningLedger('work-0002', '2026-10-01').replace(/status: (?:doing|todo)/g, 'status: done'));
  await startWork(root, 'work-0002', { steps: ['Finish'] }, today);
  await assert.rejects(startWork(root, 'work-0002', { steps: ['Again'] }, today), /implementation has started already/);
});

test('a step without a phase is an implementation step, and a phase is planning or implementation', async t => {
  const root = planningFolder(temporary(t));
  const header = (steps: string) => `---\nschema_version: 2\nkind: ledger\nwork_id: work-0001\nupdated: "2026-10-14"\nblocked: null\nsteps:\n${steps}---\n\n# Ledger\n`;
  write(path.join(root, 'active/0001-existing/ledger.md'), header('  - title: "Build"\n    status: doing\n'));
  assert.deepEqual([(await workStatus(root, 'work-0001')).steps, errorsOf(root)], [[{ title: 'Build', status: 'doing' }], []]);
  // A step added to work with implementation steps is one too, after the others: only work not
  // started, with no implementation step yet, is being planned.
  assert.deepEqual((await addSteps(root, 'work-0001', ['Ship'], today)).steps, [{ title: 'Build', status: 'doing' }, { title: 'Ship', status: 'todo' }]);
  writeFileSync(path.join(root, 'active/0001-existing/plan.md'), plan('work-0001', { implementation_status: 'unknown' }));
  write(path.join(root, 'active/0001-existing/ledger.md'), header('  - title: "Plan"\n    status: done\n    phase: planning\n'));
  assert.deepEqual((await addSteps(root, 'work-0001', ['Ship'], today)).steps.at(-1), { title: 'Ship', status: 'todo' }, 'implementation unknown is past planning');
  write(path.join(root, 'active/0001-existing/ledger.md'), header('  - title: "Design"\n    status: done\n    phase: planning\n  - title: "Build"\n    status: todo\n    phase: implementation\n'));
  assert.deepEqual([(await workStatus(root, 'work-0001')).steps, errorsOf(root)], [[{ title: 'Design', status: 'done', phase: 'planning' }, { title: 'Build', status: 'todo' }], []]);
  write(path.join(root, 'active/0001-existing/ledger.md'), header('  - title: "Build"\n    status: todo\n    phase: later\n'));
  assert.match(errorsOf(root).join('\n'), /Ledger step 1 phase must be planning, proposed or implementation/);
});

test('the design is accepted, then implementation starts with a ledger of its steps', async t => {
  const root = planningFolder(temporary(t));
  await assert.rejects(startWork(root, 'work-0001', { steps: ['Build'] }, today), /accept it before implementation starts/);
  const accepted = await acceptWork(root, 'work-0001', today);
  assert.deepEqual([accepted.designStatus, accepted.acceptedAt, accepted.updated], ['accepted', '2026-10-14', '2026-10-14']);
  assert.match((await acceptWork(root, 'work-0001', today)).warnings[0], /already accepted on 2026-10-14/);
  assert.equal(read(root, 'active/0001-existing/plan.md'), plan('work-0001', { updated: '"2026-10-14"', design_status: 'accepted', accepted_at: '"2026-10-14"' }), 'only the changed lines are rewritten');
  // Blocked while it was planned: starting it means it is no longer blocked.
  await setState(root, 'work-0001', { kind: 'blocked', note: 'Waiting for the API key' }, today);
  const started = await startWork(root, 'work-0001', { steps: ['Build the cart', 'Review'] }, today);
  assert.equal(started.implementationStatus, 'in_progress');
  assert.deepEqual([started.state?.kind, started.blocked], ['working', null]);
  assert.deepEqual(started.steps, [{ title: 'Build the cart', status: 'todo' }, { title: 'Review', status: 'todo' }]);
  assert.equal(started.progress, '0 of 2 steps done · 2 left');
  assert.match(read(root, 'active/0001-existing/ledger.md'), /\nsteps:\n  - title: "Build the cart"\n    status: todo\n  - title: "Review"\n    status: todo\n---\n$/);
  assert.deepEqual(errorsOf(root), []);
  await assert.rejects(startWork(root, 'work-0001', { steps: ['Again'] }, today), /implementation has started already/);
  await assert.rejects(startWork(root, 'work-0002', { steps: ['A', 'A'] }, today), /unique/);
  await assert.rejects(startWork(root, 'work-0002', { steps: [] }, today), /at least one/);
  await assert.rejects(startWork(root, 'work-0009', { steps: ['A'] }, today), /work-0009 is not registered/);
  await assert.rejects(startWork(root, 'nonsense', { steps: ['A'] }, today), /such as work-0001/);
});

test('steps are added, set, renamed and removed, and the state is declared, blocked keeping its reason in the ledger', async t => {
  const root = planningFolder(temporary(t));
  await acceptWork(root, 'work-0001', today);
  await startWork(root, 'work-0001', { steps: ['Build'] }, today);
  const added = await addSteps(root, 'work-0001', ['Test', 'Ship'], { today: '2026-10-15' });
  assert.deepEqual(added.steps.map(step => step.title), ['Build', 'Test', 'Ship']);
  assert.equal(added.updated, '2026-10-15', 'the plan records the date too');
  await assert.rejects(addSteps(root, 'work-0001', ['Test'], today), /already has these steps: Test/);
  assert.deepEqual((await setStepStatus(root, 'work-0001', 'Build', 'done', today)).steps[0], { title: 'Build', status: 'done' });
  await assert.rejects(setStepStatus(root, 'work-0001', 'Missing', 'done', today), /no step "Missing". Its steps: "Build", "Test", "Ship"/);
  await assert.rejects(setStepStatus(root, 'work-0001', 'Build', 'finished' as never, today), /todo, doing or done/);
  assert.equal((await renameStep(root, 'work-0001', 'Test', 'Test it', today)).steps[1].title, 'Test it');
  await assert.rejects(renameStep(root, 'work-0001', 'Test it', 'Ship', today), /already has a step "Ship"/);
  const removed = await removeStep(root, 'work-0001', 'Ship', today);
  assert.deepEqual(removed.steps.map(step => step.title), ['Build', 'Test it']);
  const blocked = await setState(root, 'work-0001', { kind: 'blocked', note: 'Waiting for the API key' }, { ...today, now: '2026-10-15T09:00:00.000Z' });
  assert.deepEqual([blocked.blocked, blocked.state], ['Waiting for the API key', { kind: 'blocked', note: 'Waiting for the API key', since: '2026-10-15T09:00:00.000Z' }]);
  assert.match(read(root, 'active/0001-existing/ledger.md'), /^blocked: "Waiting for the API key"\n[^]*---\n$/m, 'only the header changes');
  assert.match(read(root, 'active/0001-existing/plan.md'), /^state: blocked\nstate_note: "Waiting for the API key"\nstate_since: "2026-10-15T09:00:00.000Z"$/m);
  // Whose turn it is says what for; another state clears the blocker, and none clears the state.
  await assert.rejects(setState(root, 'work-0001', { kind: 'your_turn' }, today), /Say what for: what the user is to do/);
  await assert.rejects(setState(root, 'work-0001', { kind: 'done' }, today), /one of planning, working, waiting, your_turn, blocked/);
  const turn = await setState(root, 'work-0001', { kind: 'your_turn', note: 'Merge owner/repo#12' }, today);
  assert.deepEqual([turn.blocked, turn.state?.kind, turn.state?.note], [null, 'your_turn', 'Merge owner/repo#12']);
  assert.doesNotMatch(read(root, 'active/0001-existing/plan.md'), /state_slate/, 'a plan that names no slate gets no field for one');
  // An ask at a slate names one of the work item's slates (a page from before slates is one), with your_turn only; the next state clears it.
  write(path.join(root, 'active/0001-existing/slates/layout/slate.tsx'), 'export default function Slate() { return null; }\n');
  await assert.rejects(setState(root, 'work-0001', { kind: 'your_turn', note: 'Pick a layout', slate: 'colours' }, today), /has no slate "colours": its slates are layout/);
  await assert.rejects(setState(root, 'work-0001', { kind: 'waiting', note: 'CI', slate: 'layout' }, today), /goes with your_turn only/);
  const asking = await setState(root, 'work-0001', { kind: 'your_turn', note: 'Pick a layout', slate: 'layout' }, today);
  assert.deepEqual([asking.state?.note, asking.state?.slate], ['Pick a layout', 'layout']);
  assert.match(read(root, 'active/0001-existing/plan.md'), /^state_slate: "layout"$/m);
  assert.deepEqual(errorsOf(root), []);
  const next = await setState(root, 'work-0001', { kind: 'working' }, today);
  assert.equal(next.state?.slate, undefined);
  assert.match(read(root, 'active/0001-existing/plan.md'), /^state_slate: null$/m);
  assert.equal((await setState(root, 'work-0001', { kind: null }, today)).state, null);
  assert.deepEqual(errorsOf(root), []);
});

test('closing refuses while items are open, then completes and archives, repairing links; reopening reverses it', async t => {
  const root = planningFolder(temporary(t));
  await acceptWork(root, 'work-0001', today);
  await startWork(root, 'work-0001', { steps: ['Build', 'Review'] }, today);
  await setStepStatus(root, 'work-0001', 'Build', 'done', today);
  await setState(root, 'work-0001', { kind: 'blocked', note: 'Review pending' }, today);
  await assert.rejects(closeWork(root, 'work-0001', today), (error: WorkError) => {
    assert.deepEqual(error.problems, ['Step "Review" is todo.', 'Blocked: Review pending']);
    return /cannot close while items are open/.test(error.message);
  });
  await assert.rejects(closeWork(root, 'work-0002', today), /only accepted work/);
  // Work that never started has nothing to show as done.
  await acceptWork(root, 'work-0002', today);
  await assert.rejects(closeWork(root, 'work-0002', today), /ledger has no implementation steps/);
  await setStepStatus(root, 'work-0001', 'Review', 'done', today);
  await setState(root, 'work-0001', { kind: 'working' }, today);
  const closed = await closeWork(root, 'work-0001', { today: '2026-10-16' });
  assert.deepEqual([closed.path, closed.location, closed.implementationStatus, closed.completedAt, closed.plan], ['archive/0001-existing', 'archive', 'complete', '2026-10-16', 'archive/0001-existing/plan.md']);
  // Closed work keeps how it ended: no one's turn any more.
  assert.equal(closed.state, null);
  assert.ok(!existsSync(path.join(root, 'active/0001-existing')));
  assert.deepEqual(JSON.parse(read(root, 'planning.json')).work_items[0], { id: 'work-0001', path: 'archive/0001-existing', current_plan: 'archive/0001-existing/plan.md' });
  // Links into the moved folder and out of it follow; links within it, and code, stay.
  assert.equal(read(root, 'README.md'), '# Planning\n\n- [Existing](archive/0001-existing/plan.md)\n- [Ledger][ledger]\n\n[ledger]: <archive/0001-existing/ledger.md>\n\n```\n[not a link](active/0001-existing/plan.md)\n```\n');
  assert.ok(read(root, 'active/0002-other/plan.md').includes('[the first](../../archive/0001-existing/plan.md#why)'));
  assert.ok(read(root, 'archive/0001-existing/plan.md').includes('[the other work](../../active/0002-other/plan.md) and [the glossary](../../notes/glossary.md)'));
  assert.ok(closed.changed.includes('README.md') && closed.changed.includes('active/0002-other/plan.md'));
  assert.deepEqual(errorsOf(root), []);
  await assert.rejects(archiveWork(root, 'work-0001', {}, today), /not in active/);
  await assert.rejects(reopenWork(root, 'work-0001', { steps: [] }, today), /Give the steps/);
  await assert.rejects(reopenWork(root, 'work-0001', { steps: ['Review'] }, today), /already has these steps: Review/);
  const reopened = await reopenWork(root, 'work-0001', { steps: ['Fix the follow-up'] }, { today: '2026-10-17' });
  assert.deepEqual([reopened.path, reopened.implementationStatus, reopened.completedAt, reopened.updated], ['active/0001-existing', 'in_progress', null, '2026-10-17']);
  assert.deepEqual(reopened.steps.at(-1), { title: 'Fix the follow-up', status: 'todo' });
  assert.ok(read(root, 'README.md').includes('[Existing](active/0001-existing/plan.md)'));
  assert.deepEqual(errorsOf(root), []);
  // Work that is not complete is archived only as superseded or abandoned, with the reason recorded.
  await assert.rejects(archiveWork(root, 'work-0002', {}, today), /not complete: archive it as superseded/);
  await assert.rejects(archiveWork(root, 'work-0002', { disposition: 'abandoned' }, today), /reason/);
  await assert.rejects(archiveWork(root, 'work-0002', { reason: 'Never recorded.' }, today), /only with a disposition/);
  await assert.rejects(archiveWork(root, 'work-0002', { disposition: 'abandoned', supersededBy: 'work-0001', reason: 'x' }, today), /Only superseded work/);
  await assert.rejects(archiveWork(root, 'work-0002', { disposition: 'superseded', supersededBy: 'work-0009' }, today), /work-0009 is not registered/);
  const archived = await archiveWork(root, 'work-0002', { disposition: 'abandoned', reason: 'The tools moved elsewhere.' }, today);
  assert.deepEqual([archived.path, archived.designStatus], ['archive/0002-other', 'abandoned']);
  assert.match(read(root, 'archive/0002-other/plan.md'), /## Outcome\n\n- 2026-10-14: Archived as abandoned: The tools moved elsewhere\.\n$/);
  assert.ok(read(root, 'active/0001-existing/plan.md').includes('[the other work](../../archive/0002-other/plan.md)'));
  assert.deepEqual(errorsOf(root), []);
  const status = await workStatus(root, 'work-0001');
  assert.deepEqual(status.statistics, { reports: 0, agentMinutes: 0, tokens: null, primaryModel: null });
  // Superseded work with open steps: the plan says by what, and reopening accepts it again.
  await assert.rejects(archiveWork(root, 'work-0001', {}, today), (error: WorkError) => error.problems.includes('Step "Fix the follow-up" is todo.'));
  // Naming the work that supersedes it is enough.
  const superseded = await archiveWork(root, 'work-0001', { supersededBy: 'work-0002', reason: 'Folded into the tools work' }, today);
  assert.deepEqual([superseded.location, superseded.designStatus], ['archive', 'superseded']);
  assert.match(read(root, 'archive/0001-existing/plan.md'), /^superseded_by: "work-0002"$/m);
  assert.match(read(root, 'archive/0001-existing/plan.md'), /## Outcome\n\n- 2026-10-14: Archived as superseded by work-0002: Folded into the tools work\.\n$/);
  assert.deepEqual(errorsOf(root), []);
  const again = await reopenWork(root, 'work-0001', { steps: ['Pick it up again'] }, today);
  assert.deepEqual([again.designStatus, again.location], ['accepted', 'active']);
  assert.match(read(root, 'active/0001-existing/plan.md'), /^superseded_by: null$/m);
});

test('coord check flags archived work left open without a disposition', async t => {
  const root = planningFolder(temporary(t));
  await acceptWork(root, 'work-0001', today);
  await startWork(root, 'work-0001', { steps: ['Build'] }, today);
  // Moved by hand, as the archive tool would refuse.
  mkdirSync(path.join(root, 'archive'));
  renameSync(path.join(root, 'active/0001-existing'), path.join(root, 'archive/0001-existing'));
  writeFileSync(path.join(root, 'planning.json'), read(root, 'planning.json').replaceAll('active/0001-existing', 'archive/0001-existing'));
  assert.deepEqual(errorsOf(root), ['archive/0001-existing/plan.md: archived with 1 open ledger item but neither superseded nor abandoned; reopen it, close it, or give it that disposition']);
  writeFileSync(path.join(root, 'archive/0001-existing/plan.md'), read(root, 'archive/0001-existing/plan.md').replace('design_status: accepted', 'design_status: abandoned'));
  assert.deepEqual(errorsOf(root), []);
});

test('a current_plan other than the work folder\'s plan.md is refused before anything is written', async t => {
  const root = planningFolder(temporary(t));
  const registry = JSON.parse(read(root, 'planning.json'));
  const before = read(root, 'active/0002-other/plan.md');
  for (const pointer of ['active/0002-other/plan.md', 'active/0001-existing/../0002-other/plan.md']) {
    registry.work_items[0].current_plan = pointer;
    writeFileSync(path.join(root, 'planning.json'), JSON.stringify(registry, null, 2) + '\n');
    await assert.rejects(acceptWork(root, 'work-0001', today), /current_plan must be active\/0001-existing\/plan\.md/);
  }
  assert.equal(read(root, 'active/0002-other/plan.md'), before);
});

test('remotes name their repository in one spelling: owner/repo on GitHub, in full elsewhere', () => {
  for (const spelling of ['git@github.com:Example/Shop.git', 'ssh://git@github.com/example/shop', 'ssh://git@github.com:22/example/shop.git', 'https://github.com/example/shop.git', 'https://user@GitHub.com/example/shop/', 'git://github.com/example/shop']) {
    assert.deepEqual(remoteRepository(spelling), { repository: 'example/shop', web: 'https://github.com/example/shop' }, spelling);
  }
  assert.deepEqual(remoteRepository('https://gitlab.com/group/sub/api.git'), { repository: 'gitlab.com/group/sub/api', web: null });
  assert.equal(remoteRepository(null), null);
  for (const local of ['/srv/git/shop.git', 'file:///srv/git/shop.git', 'C:/repos/shop.git', 'C:\\repos\\shop.git']) assert.equal(remoteRepository(local), null, local);
});

test('coord check attributes findings to the files asked about and runs registered checkers', async t => {
  const root = planningFolder(temporary(t));
  writeFileSync(path.join(root, 'active/0001-existing/plan.md'), plan('work-0001').replace('title: "Existing work"', 'title: 1.5'));
  const [whole] = await checkPaths([root]);
  assert.deepEqual(whole.errors, ['active/0001-existing/plan.md: ambiguous implicit YAML scalar; quote intended strings']);
  assert.deepEqual((await checkPaths([path.join(root, 'active/0001-existing/plan.md')]))[0].errors, whole.errors);
  assert.deepEqual((await checkPaths([path.join(root, 'active/0002-other/plan.md')]))[0].errors, [], 'another file has no findings');
  assert.deepEqual((await checkPaths([path.join(root, 'active/0001-existing')]))[0].errors, whole.errors, 'a folder gets the findings about its files');
  writeFileSync(path.join(root, 'planning.json'), read(root, 'planning.json').replace('"schema_version": 3', '"schema_version": 1'));
  assert.deepEqual((await checkPaths([path.join(root, 'planning.json')]))[0].errors, ['registry schema_version must be integer 3']);
  const outside = await checkPaths([tmpdir()]);
  assert.match(outside[0].errors[0], /not inside a planning folder/);
  // Diagram files are checked as diagrams, with the line and column of each problem.
  write(path.join(root, 'active/0001-existing/model.puml'), '@startuml\nclass A\nclass B\nA -up-> B\n@enduml\n');
  const [diagram] = await checkPaths([path.join(root, 'active/0001-existing/model.puml')]);
  assert.equal(diagram.errors.length, 1);
  assert.match(diagram.errors[0], /^active\/0001-existing\/model\.puml:4:\d+: .*remove the direction `up`/);
  // A whole folder's check finds them too; a proposal reads its baseline beside it, never outside the planning folder.
  write(path.join(root, 'active/0001-existing/model.puml'), '@startuml\nclass A\n@enduml\n');
  write(path.join(root, 'active/0001-existing/proposal.puml'), "@startuml\n' coord proposal model.puml\nclass A\nclass B\n@enduml\n");
  write(path.join(root, 'active/0002-other/proposal.puml'), "@startuml\n' coord proposal ../../../outside.puml\nclass A\n@enduml\n");
  write(path.join(root, '..', 'outside.puml'), '@startuml\nclass A\n@enduml\n');
  const errors = (await checkPaths([root]))[0].errors.filter(error => error.includes('.puml'));
  assert.deepEqual(errors.map(error => error.split(':')[0]), ['active/0002-other/proposal.puml']);
  assert.match(errors[0], /outside\.puml does not exist/);
  // Other kinds of file can register their own checker.
  write(path.join(root, 'active/0001-existing/notes.txt'), 'x');
  fileCheckers.set('.txt', (_, file) => ({ errors: [file + ': checked'], warnings: [] }));
  t.after(() => fileCheckers.delete('.txt'));
  assert.ok((await checkPaths([path.join(root, 'active/0001-existing/notes.txt')]))[0].errors.includes('active/0001-existing/notes.txt: checked'));
});

test('coord check warns about a diagram no document links, and checks the project name', async t => {
  const root = planningFolder(temporary(t));
  write(path.join(root, 'active/0001-existing/diagrams/model.puml'), '@startuml\nclass A\n@enduml\n');
  write(path.join(root, 'notes.puml'), '@startuml\nclass B\n@enduml\n');
  const unlinked = (await checkPaths([root]))[0].warnings.filter(warning => warning.includes('links this diagram'));
  assert.deepEqual(unlinked, ['active/0001-existing/diagrams/model.puml: no document links this diagram; link it from the plan under the heading it explains'], 'a diagram outside every work folder is not a work item\'s');
  // A link from any document of the planning folder counts: another work item's plan, or a note outside every work item.
  const other = read(root, 'active/0002-other/plan.md');
  writeFileSync(path.join(root, 'active/0002-other/plan.md'), other + '\n[Their model](../0001-existing/diagrams/model.puml)\n');
  assert.deepEqual((await checkPaths([path.join(root, 'active/0001-existing/diagrams/model.puml')]))[0].warnings, []);
  writeFileSync(path.join(root, 'active/0002-other/plan.md'), other);
  writeFileSync(path.join(root, 'notes/glossary.md'), '# Glossary\n\n[Model](../active/0001-existing/diagrams/model.puml)\n');
  assert.deepEqual((await checkPaths([path.join(root, 'active/0001-existing/diagrams/model.puml')]))[0].warnings, []);
  writeFileSync(path.join(root, 'notes/glossary.md'), '# Glossary\n');
  writeFileSync(path.join(root, 'active/0001-existing/plan.md'), plan('work-0001') + '\n## Model\n\n[The model](diagrams/model.puml)\n');
  assert.deepEqual((await checkPaths([path.join(root, 'active/0001-existing/diagrams/model.puml')]))[0].warnings, []);
  const registry = JSON.parse(read(root, 'planning.json'));
  writeFileSync(path.join(root, 'planning.json'), JSON.stringify({ ...registry, name: 'Shop' }));
  assert.deepEqual(validatePlanning(root).errors, []);
  writeFileSync(path.join(root, 'planning.json'), JSON.stringify({ ...registry, name: ' ' }));
  assert.deepEqual(validatePlanning(root).errors, ['name must be a nonempty string of at most 100 characters']);
  // A project's folders are absolute paths, none at all too.
  writeFileSync(path.join(root, 'planning.json'), JSON.stringify({ ...registry, folders: [] }));
  assert.deepEqual(validatePlanning(root).errors, []);
  // Windows and POSIX paths alike: a planning folder may be read on another system, which leaves out (and warns of) the other's.
  writeFileSync(path.join(root, 'planning.json'), JSON.stringify({ ...registry, folders: ['C:\\Dev\\shop', '/home/someone/shop', '\\\\server\\share\\shop'] }));
  const checked = validatePlanning(root), foreign = process.platform === 'win32' ? ['/home/someone/shop'] : ['C:\\Dev\\shop', '\\\\server\\share\\shop'];
  assert.deepEqual(checked.errors, []);
  assert.deepEqual(checked.warnings.filter(warning => warning.includes('another system')).map(warning => foreign.find(folder => warning.includes(folder))), foreign);
  for (const folders of ['C:/x', ['relative/folder'], [''], [7]]) {
    writeFileSync(path.join(root, 'planning.json'), JSON.stringify({ ...registry, folders }));
    assert.deepEqual(validatePlanning(root).errors, ['folders must be an array of absolute folder paths'], JSON.stringify(folders));
  }
});

test('coord check warns about an active plan without a summary, and refuses one that is not text', async t => {
  const root = planningFolder(temporary(t));
  const warned = () => validatePlanning(root).warnings.filter(warning => warning.includes('summary'));
  assert.deepEqual(warned(), [
    'active/0001-existing/plan.md: no summary: add one to the header, two or three plain sentences on what the work is, why, and where it stands',
    'active/0002-other/plan.md: no summary: add one to the header, two or three plain sentences on what the work is, why, and where it stands',
  ]);
  assert.deepEqual((await checkPaths([path.join(root, 'active/0001-existing/plan.md')]))[0].warnings.length, 1, 'only the plan asked about');
  writeFileSync(path.join(root, 'active/0001-existing/plan.md'), plan('work-0001', { summary: '"Saved carts. Planned."' }));
  writeFileSync(path.join(root, 'active/0002-other/plan.md'), plan('work-0002', { summary: '" "' }));
  assert.deepEqual(warned().map(warning => warning.split(':')[0]), ['active/0002-other/plan.md'], 'a blank summary is none');
  writeFileSync(path.join(root, 'active/0002-other/plan.md'), plan('work-0002', { summary: '[one, two]' }));
  assert.deepEqual(validatePlanning(root).errors, ['active/0002-other/plan.md: summary must be a string or null']);
  // Archived work is not asked for one.
  writeFileSync(path.join(root, 'active/0002-other/plan.md'), plan('work-0002'));
  await archiveWork(root, 'work-0002', { disposition: 'abandoned', supersededBy: null, reason: 'Not needed.' }, today);
  assert.deepEqual(warned(), []);
});

test('a work item is in the projects its plan lists: projects of the home, by their planning folders\' names', async t => {
  const directory = temporary(t);
  const root = planningFolder(directory, 'main');
  planningFolder(directory, 'harbor');
  // Each once, as its folder spells it; the project that keeps the work is listed like any other.
  const created = await createWork(root, { title: 'Across projects', projects: ['harbor', 'main', caseless ? 'HARBOR' : 'harbor'] }, today);
  assert.deepEqual(created.projects, ['harbor', 'main']);
  assert.ok(read(root, created.plan).includes('\nprojects: ["harbor", "main"]\n'));
  assert.deepEqual(errorsOf(root), []);
  assert.deepEqual((await updateWork(root, 'work-0001', { projects: ['harbor'] }, today)).projects, ['harbor']);
  await assert.rejects(updateWork(root, 'work-0001', { projects: ['nowhere'] }, today), /"nowhere" names no project of the home: .*\(harbor, main\)/);
  // No projects: it is in the project that keeps it again.
  await updateWork(root, 'work-0001', { projects: [] }, today);
  assert.equal((await workStatus(root, 'work-0001')).projects, undefined);
  assert.equal((await updateWork(root, 'work-0002', { projects: [] }, today)).changed.length, 0, 'a plan that never listed projects is left as it is');
  // The check takes names only, and warns of one that names no project of the home.
  write(path.join(root, 'active/0002-other/plan.md'), plan('work-0002', { projects: '["nowhere"]' }));
  assert.ok(validatePlanning(root).warnings.some(message => /projects lists nowhere, which names no project of the home/.test(message)));
  write(path.join(root, 'active/0002-other/plan.md'), plan('work-0002', { projects: '["a/b"]' }));
  assert.ok(errorsOf(root).some(message => /projects must be a list of projects/.test(message)));
});
