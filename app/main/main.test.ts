// Unit tests for the main-process modules that do not need Electron.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { RotatingLog } from './log.ts';
import { containedFile, contentSecurityPolicy, isEntry, originOf } from './windows/protocol.ts';
import { HomeDatabase } from '@envsemble/coord/planning';
import { AppState, placeRow, savedPlace } from './appState.ts';
import { appLink, editorLink } from './windows/launch.ts';
import { target as tabTarget } from '../shared/validate.ts';
import type { Target } from '../shared/contract.ts';

const temporary = () => mkdtempSync(path.join(tmpdir(), 'coord-main-'));

test('the renderer and planning protocol never resolve outside their folder', () => {
  const base = path.resolve('/app/renderer');
  assert.equal(containedFile(base, '/index.html'), path.join(base, 'index.html'));
  assert.equal(containedFile(base, '/'), path.join(base, 'index.html'));
  for (const escape of ['/../main/index.js', '/..%2Fmain%2Findex.js', '/assets/..\\..\\x', '/%00', '/%E0%A4%A']) assert.equal(containedFile(base, escape), null, escape);
  assert.equal(originOf('coord://app/index.html'), 'coord://app');
  assert.equal(originOf('http://localhost:5173/x'), 'http://localhost:5173');
  assert.equal(originOf('not a url'), null);
  // A window navigates on its own origin only to its own page.
  assert.equal(isEntry('coord://app/index.html#top', 'coord://app/index.html'), true);
  assert.equal(isEntry('http://localhost:5173/', 'http://localhost:5173/'), true);
  for (const away of ['coord://app/app/src/plan/sessions.ts:12', 'coord://planning/f-0/README.md', 'https://app/index.html']) assert.equal(isEntry(away, 'coord://app/index.html'), false, away);
  assert.match(contentSecurityPolicy, /default-src 'none'/);
  assert.doesNotMatch(contentSecurityPolicy, /unsafe-eval|script-src[^;]*unsafe-inline/);
});

test('the log rotates and keeps a bounded number of files', () => {
  const directory = temporary();
  try {
    const log = new RotatingLog(directory, { maxBytes: 400, keep: 2 });
    for (let index = 0; index < 40; index++) log.info('line ' + index, { index });
    assert.deepEqual(readdirSync(directory).sort(), ['coord.1.log', 'coord.2.log', 'coord.log']);
    assert.match(readFileSync(path.join(directory, 'coord.log'), 'utf8'), /line 39/);
    for (const line of readFileSync(path.join(directory, 'coord.log'), 'utf8').trim().split('\n')) assert.ok(JSON.parse(line).time);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('windows, their places per computer and the shared settings are kept in the home database', () => {
  const directory = temporary();
  const database = HomeDatabase.open(directory);
  try {
    const state = new AppState(database);
    // The theme preference is kept for every window; the system's is the default and is not stored.
    assert.equal(state.theme, 'system');
    state.setTheme('dark');
    assert.equal(new AppState(database).theme, 'dark');
    state.setTheme('system');
    assert.equal(database.setting('theme'), null);
    // What the user has seen, per computer and project: a change merges into what is stored, a start
    // never replaces a record, and forgetting a paired computer forgets its projects' records only.
    const project = 'f-' + 'b'.repeat(32);
    const begin = { at: '2026-11-20T10:00:00.000Z', opened: ['work-0001'], all: ['work-0001', 'work-0002'] };
    state.updateSeen(null, project, { start: begin });
    state.updateSeen(null, project, { start: { ...begin, opened: [] }, work: { 'work-0001': { files: { 'slates/a': '' } } } });
    state.updateSeen('host-0001', project, { start: begin, work: { 'work-0001': { files: { 'slates/b': '' } } } });
    state.updateSeen(null, project, { work: { 'work-0001': { files: { 'diagrams/x.puml': 'r1' } } } });
    assert.deepEqual(new AppState(database).seen(null, [project, 'f-' + 'c'.repeat(32)]), {
      [project]: { since: begin.at, work: { 'work-0001': { opened: begin.at, files: { 'slates/a': '', 'diagrams/x.puml': 'r1' } } }, roadmap: { at: begin.at, ids: begin.all } },
      ['f-' + 'c'.repeat(32)]: null,
    });
    state.forgetSeen('host-0001');
    assert.equal(state.seen('host-0001', [project])[project], null);
    assert.notEqual(state.seen(null, [project])[project], null);
    // A window on this computer with places of a local project, and places of a paired computer's project it showed before.
    const local = database.addProject(path.join(directory, 'planning', 'shop'), 'Shop');
    database.db.prepare('INSERT INTO paired_computer (id, host_id, name, origin, device_id, token, paired_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('c1', 'host-0001', 'Laptop', 'http://100.64.0.2:7346', 'd-' + 'a'.repeat(32), Buffer.from('plain:x'), '2026-10-15T00:00:00.000Z');
    const remote = database.addProject('/home/me/.coord/planning/harbor', 'Harbor', 'c1');
    const window = state.addWindow(null, { x: 10, y: 20, width: 900, height: 700 });
    state.updateWindow(window, { maximized: true });
    assert.deepEqual(state.windows(), [{ id: window, computerId: null, bounds: { x: 10, y: 20, width: 900, height: 700 }, maximized: true }]);
    state.savePlaces(window, null, [{ projectRowId: local.id, kind: 'project', target: null, active: false }, { projectRowId: local.id, kind: 'work', target: '{"work":"work-0001"}', active: true }], []);
    state.savePlaces(window, 'c1', [{ projectRowId: remote.id, kind: 'project', target: null, active: true }], []);
    state.savePlaces(window, null, [{ projectRowId: local.id, kind: 'file', target: '{"path":"README.md"}', active: true }], [local.id]);
    assert.deepEqual(state.places(window, null).map(place => [place.kind, place.target, place.active]), [['file', '{"path":"README.md"}', true]], 'saving replaces the computer\'s places');
    assert.deepEqual(state.places(window, 'c1').map(place => place.projectRowId), [remote.id], 'and keeps the other computer\'s');
    // A computer that did not answer at the start (nothing loaded), or a project whose folder was not
    // a planning folder then: saving keeps the places it could not show, after the others.
    const missing = database.addProject(path.join(directory, 'planning', 'gone'), 'Gone');
    state.savePlaces(window, null, [{ projectRowId: local.id, kind: 'project', target: null, active: false }, { projectRowId: missing.id, kind: 'file', target: '{"path":"a.md"}', active: true }], [local.id, missing.id]);
    state.savePlaces(window, 'c1', [], []);
    assert.deepEqual(state.places(window, 'c1').map(place => place.projectRowId), [remote.id], 'the offline computer keeps its places');
    state.savePlaces(window, null, [{ projectRowId: local.id, kind: 'work', target: '{"work":"work-0002"}', active: true }], [local.id]);
    assert.deepEqual(state.places(window, null).map(place => [place.projectRowId, place.kind, place.active]), [[local.id, 'work', true], [missing.id, 'file', false]], 'the missing folder keeps its place, no longer active');
    state.savePlaces(window, null, [], [local.id, missing.id]);
    assert.deepEqual(state.places(window, null), [], 'once loaded, closing them removes them');
    // A work item's place at a step the search found loads back at it, saved and read as the window does.
    const { kind, ...rest } = { kind: 'work', work: 'work-0001', anchor: null, step: 'Build' } satisfies Target;
    state.savePlaces(window, null, [{ projectRowId: local.id, kind, target: JSON.stringify(rest), active: true }], [local.id]);
    assert.deepEqual(state.places(window, null).map(saved => tabTarget({ kind: saved.kind, ...saved.target && JSON.parse(saved.target) })), [{ kind: 'work', work: 'work-0001', anchor: null, step: 'Build' }]);
    // Twenty places kept for a folder not listed, then forty of another project: a window holds forty,
    // its own first, so its saves keep passing once the folder is listed again.
    const place = (projectRowId: number, index: number) => ({ projectRowId, kind: 'file' as const, target: `{"path":"${index}.md"}`, active: false });
    state.savePlaces(window, null, Array.from({ length: 20 }, (_, index) => place(missing.id, index)), [missing.id]);
    state.savePlaces(window, null, Array.from({ length: 40 }, (_, index) => place(local.id, index)), [local.id]);
    assert.deepEqual(state.places(window, null).map(place => place.projectRowId), Array(40).fill(local.id));
    database.db.prepare('INSERT INTO place (window_id, project_id, position, kind, target, active) VALUES (?, ?, 99, \'project\', NULL, 0)').run(window, missing.id);
    assert.equal(state.places(window, null).length, 40, 'a window never loads more than it can save');
    state.removeWindow(window);
    assert.deepEqual([state.windows(), state.places(window, null)], [[], []], 'a closed window goes with its places');
  } finally { database.close(); rmSync(directory, { recursive: true, force: true }); }
});

async function waitFor(condition: () => boolean, timeout = 5000) {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeout) throw new Error('Timed out');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

test('Coord refuses to start without its sandbox, and a released build refuses debuggers', async () => {
  const { startupRefusal } = await import('./startupRefusal.ts');
  const check = (switches: string[], options: { packaged?: boolean; endToEndBuild?: boolean; environment?: NodeJS.ProcessEnv } = {}) =>
    startupRefusal({ hasSwitch: name => switches.includes(name), environment: options.environment ?? {}, packaged: options.packaged ?? true, endToEndBuild: options.endToEndBuild ?? false });
  assert.equal(check([]), null);
  assert.deepEqual(check(['no-sandbox']), { reason: 'sandbox', switches: ['no-sandbox'] });
  assert.deepEqual(check([], { environment: { ELECTRON_DISABLE_SANDBOX: '1' } }), { reason: 'sandbox', switches: ['ELECTRON_DISABLE_SANDBOX'] });
  assert.deepEqual(check(['no-sandbox'], { endToEndBuild: true }), { reason: 'sandbox', switches: ['no-sandbox'] }, 'no build may drop the sandbox');
  for (const name of ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk']) assert.deepEqual(check([name]), { reason: 'debugging', switches: [name] }, name);
  assert.equal(check(['remote-debugging-port', 'inspect'], { endToEndBuild: true }), null, 'the end-to-end build lets Playwright attach');
  assert.equal(check(['remote-debugging-port'], { packaged: false }), null, 'development runs are not packaged');
});

test('a window saves the place it shows as a row of its project, and loads it back', () => {
  const projectId = 'f-' + 'a'.repeat(32);
  const plan = { projectId, target: { kind: 'work' as const, work: 'work-0001', anchor: null } };
  assert.deepEqual(placeRow(plan), { projectId, kind: 'work', target: '{"work":"work-0001","anchor":null}' });
  assert.deepEqual(savedPlace(projectId, placeRow(plan)!), plan);
  // A ledger step the search found is pointed out once, not again at the next start.
  assert.deepEqual(placeRow({ projectId, target: { kind: 'work', work: 'work-0001', anchor: null, step: 'Build the hub' } }), { projectId, kind: 'work', target: '{"work":"work-0001","anchor":null}' });
  // The hub filtered to a project, and a project's statistics and roadmap, are rows of that project.
  for (const page of [{ page: 'hub' as const, projectId }, { page: 'statistics' as const, projectId }, { page: 'roadmap' as const, projectId }]) assert.deepEqual(savedPlace(projectId, placeRow(page)!), page);
  // The hub of every project is no row: a window without one opens on the hub.
  assert.equal(placeRow({ page: 'hub', projectId: null }), null);
  // A row that cannot be read loads as nothing.
  assert.deepEqual(savedPlace(projectId, { kind: 'file', target: '{"path":"README.md"}' }), { projectId, target: { kind: 'file', path: 'README.md' } });
  assert.equal(savedPlace(projectId, { kind: 'file', target: '{"path":"../x"}' }), null);
  assert.equal(savedPlace(projectId, { kind: 'work', target: 'not json' }), null);
  // A plan's statistics are a place of their own.
  const statistics = { projectId, target: { kind: 'work' as const, work: 'work-0001', anchor: null, view: 'statistics' as const } };
  assert.deepEqual(savedPlace(projectId, placeRow(statistics)!), statistics);
});

test('outside Coord, only applications on the allowlist and VS Code through its links open', () => {
  assert.equal(appLink('t3-thread://thread/abc'), 't3-thread://thread/abc');
  for (const refused of ['file:///C:/Windows/System32/calc.exe', 'javascript:alert(1)', 'ms-settings:', 'unknown-app://x', 'vscode://file/C:/x.bat', 'slack://open', 'not a link', 't3-thread://x\u0000y']) assert.equal(appLink(refused), null, refused);
  assert.equal(editorLink('C:\\Dev\\coord\\app\\src\\a b#.ts', 68), 'vscode://file/C:/Dev/coord/app/src/a%20b%23.ts:68');
  assert.equal(editorLink('/home/me/coord/README.md', null), 'vscode://file/home/me/coord/README.md');
});
