import test from 'node:test';
import assert from 'node:assert/strict';
import { agentId, argumentsOf, command, diagramPath, folderPath, isProjectListing, place, relativePath, seenPatch, target, uiState, ValidationError, workId } from './validate.ts';
import { defaultUiState } from './contract.ts';

const projectId = 'f-' + 'a'.repeat(32);

test('planning paths must be relative and stay inside the folder', () => {
  for (const good of ['README.md', 'active/0001-x/plan.md', 'knowledge/a b/c.md', 'archive/..hidden-ish.md']) assert.equal(relativePath(good), good);
  for (const bad of ['', '/etc/passwd', '\\\\server\\share', 'C:/Windows/win.ini', 'c:file', '../x.md', 'a/../../x.md', 'a/..', 'a\0b', 42, null, 'x'.repeat(5000)]) {
    assert.throws(() => relativePath(bad), ValidationError, String(bad));
  }
});

test('identifiers, commands and view events have exact shapes', () => {
  assert.equal(workId('work-0011'), 'work-0011');
  assert.throws(() => workId('work-11'));
  assert.throws(() => workId('../work-0011'));
  assert.equal(diagramPath('diagrams/checkout-capture.puml'), 'diagrams/checkout-capture.puml');
  for (const bad of ['../../planning.json.puml', 'diagrams/../../x.puml', '/x.puml', 'C:/x.puml', 'plan.md']) assert.throws(() => diagramPath(bad), bad);
  assert.equal(command('newWindow'), 'newWindow');
  for (const gone of ['closeFolder', 'locate', 'openFolder', 'exit', 'closeWindow', 'undo', 'paste', 'selectAll']) assert.throws(() => command(gone), /must be one of/, gone);
  // An agent is named, never its program: main's own dialog chooses that.
  assert.equal(agentId('codex'), 'codex');
  for (const bad of ['C:\\Windows\\System32\\cmd.exe', '/bin/sh', 'claude.exe']) assert.throws(() => agentId(bad), /must be one of/, bad);
});

test('argument lists reject extra arguments', () => {
  assert.deepEqual(argumentsOf([workId], ['work-0001']), ['work-0001']);
  assert.throws(() => argumentsOf([workId], ['work-0001', 'more']), /at most 1/);
  assert.throws(() => argumentsOf([workId], []), /argument 1/);
});

test("a place is a plan, a diagram or a file of a project, or one of the window's pages, and nothing else", () => {
  assert.deepEqual(target({ kind: 'work', work: 'work-0001', section: 'ledger' }), { kind: 'work', work: 'work-0001' }, 'sections are gone');
  assert.deepEqual(target({ kind: 'diagram', work: 'work-0001', path: null }), { kind: 'diagram', work: 'work-0001', path: null });
  assert.equal((target({ kind: 'diagram', work: 'work-0001', path: 'diagrams/order.puml', element: 'Order' }) as { element?: string }).element, 'Order');
  assert.deepEqual(target({ kind: 'work', work: 'work-0001', anchor: 'provenance', view: 'ledger' }), { kind: 'work', work: 'work-0001', anchor: 'provenance' }, 'the ledger view is gone: a work item shows its plan');
  assert.deepEqual(target({ kind: 'work', work: 'work-0001', view: 'statistics' }), { kind: 'work', work: 'work-0001', view: 'statistics' }, 'the statistics of a plan');
  assert.deepEqual(target({ kind: 'work', work: 'work-0001', anchor: null, step: 'Build the hub' }), { kind: 'work', work: 'work-0001', anchor: null, step: 'Build the hub' }, 'a plan with a ledger step the search found');
  assert.throws(() => target({ kind: 'work', work: 'work-0001', step: 'x'.repeat(513) }));
  for (const bad of [{ kind: 'project' }, { kind: 'view', view: 'work' }, { kind: 'diagram', work: 'work-0001', path: '../../planning.json' }, { kind: 'file', path: '../secret' }]) assert.throws(() => target(bad), JSON.stringify(bad));
  assert.deepEqual(place({ projectId, target: { kind: 'file', path: 'README.md' }, extra: 1 }), { projectId, target: { kind: 'file', path: 'README.md' } });
  assert.deepEqual(place({ page: 'hub', projectId: null }), { page: 'hub', projectId: null });
  assert.deepEqual(place({ page: 'hub', projectId }), { page: 'hub', projectId });
  assert.deepEqual(place({ page: 'statistics', projectId }), { page: 'statistics', projectId });
  assert.deepEqual(place({ page: 'roadmap', projectId }), { page: 'roadmap', projectId });
  assert.deepEqual(place({ page: 'projects', projectId }), { page: 'hub', projectId: null });
  assert.deepEqual(place({ page: 'settings', section: 'computers', projectId }), { page: 'settings', section: 'computers' });
  for (const bad of [{ page: 'project', projectId }, { page: 'hub', projectId: '../x' }, { page: 'hub' }, { page: 'roadmap', projectId: null }, { page: 'settings' }, { page: 'settings', section: 'theme' }, { projectId: '../x', target: { kind: 'file', path: 'a.md' } }, { projectId }, null]) assert.throws(() => place(bad), JSON.stringify(bad));
});

test('window state is checked deeply', () => {
  assert.deepEqual(uiState(defaultUiState), defaultUiState);
  const state = uiState({ place: { projectId, target: { kind: 'work', work: 'work-0001' } }, sidebar: { visible: false, width: 300 }, tabs: { items: [], active: null } });
  assert.deepEqual(state, { place: { projectId, target: { kind: 'work', work: 'work-0001' } } }, 'the sidebar and the tabs are gone');
  assert.throws(() => uiState({ tabs: { items: [], active: null } }), /place/);
});

test("a project's folder is a full path of the computer", () => {
  for (const good of ['C:\\Dev\\coord-workspace', 'c:/dev/harbor', '\\\\server\\share\\work', '/home/me/work']) assert.equal(folderPath(good), good);
  for (const bad of ['', 'relative/folder', 'C:relative', '..\\up', 'x'.repeat(5000), 'C:\\a\0b', 42, null]) assert.throws(() => folderPath(bad), ValidationError, String(bad));
});

test("a host's listing of its projects is taken only when it reads as one", () => {
  const listed = { id: projectId, name: 'Northwind', path: '/home/me/.coord/planning/northwind', position: 0, state: 'active', folders: ['/home/me/work'], summary: null };
  assert.equal(isProjectListing([]), true);
  assert.equal(isProjectListing([listed, { ...listed, summary: undefined }]), true);
  for (const bad of [undefined, null, 'projects', { length: 1 }, [null], [{ ...listed, id: '../x' }], [{ ...listed, state: 'gone' }], [{ ...listed, folders: '/home/me/work' }], [{ ...listed, folders: [1] }], [{ ...listed, position: '0' }], [{ ...listed, summary: 'x' }]]) {
    assert.equal(isProjectListing(bad), false, JSON.stringify(bad));
  }
});

test('what the window remembers as seen is checked: work by its ID, files inside the work folder, times as ISO times', () => {
  const patch = { work: { 'work-0001-2': { opened: '2026-11-30T10:00:00.000Z', files: { 'slates/picker': '', 'diagrams/a.puml': '0123456789abcdef' }, done: ['1x2y'] }, 'work-0002': null }, extra: 1 };
  assert.deepEqual(seenPatch(patch), { work: patch.work });
  for (const bad of [{ work: { '../x': null } }, { work: { 'work-0001': { files: { '../../x': '' } } } }, { work: { 'work-0001': { opened: 'yesterday' } } }, { roadmap: { at: '2026-11-30T10:00:00.000Z', ids: Array(20000).fill('work-0001') } }]) {
    assert.throws(() => seenPatch(bad), ValidationError);
  }
});
