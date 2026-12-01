import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildSlate, legacyAttention, listSlates, slateOf } from './slates.ts';
import { checkPaths } from '../check/checkPaths.ts';
import { temporary } from '../../cli/testing.ts';

function planning(t: test.TestContext) {
  const root = path.join(temporary(t), 'planning');
  const slate = path.join(root, 'active', '0001-cart', 'slates', 'layout');
  mkdirSync(slate, { recursive: true });
  writeFileSync(path.join(root, 'planning.json'), JSON.stringify({ schema_version: 3, name: 'shop', folders: [], work_items: [{ id: 'work-0001', path: 'active/0001-cart', current_plan: null }] }));
  return { root, slate };
}

test('a slate builds on the stack alone, from its folder: the imports the frame supplies, its files, its styles', async t => {
  const { root, slate } = planning(t);
  writeFileSync(path.join(slate, 'slate.tsx'), [
    "import { useState } from 'react';",
    "import { Button } from '@envsemble/envui';",
    "import { IconAdd } from '@envsemble/envui/icons/Add';",
    "import { useChoice } from '@envsemble/coord-slate';",
    "import options from './options.json';",
    "import './slate.css';",
    'export default function Slate() { const [n, setN] = useState(0); const choice = useChoice("n"); return <Button startIcon={<IconAdd />} onClick={() => { setN(n + 1); void choice.choose(n); }}>{options.label}</Button>; }',
  ].join('\n'));
  writeFileSync(path.join(slate, 'options.json'), '{ "label": "Add" }');
  writeFileSync(path.join(slate, 'slate.css'), '.x { color: red; }');
  const built = await buildSlate(root, slate);
  assert.ok(built.ok, JSON.stringify(built));
  assert.deepEqual(built.imports, ['@envsemble/coord-slate', '@envsemble/envui', '@envsemble/envui/icons/Add', 'react', 'react/jsx-runtime']);
  assert.deepEqual(built.inputs.sort(), ['active/0001-cart/slates/layout/options.json', 'active/0001-cart/slates/layout/slate.css', 'active/0001-cart/slates/layout/slate.tsx']);
  assert.match(built.css, /color: red/);
  assert.match(built.code, /require\("react"\)/);
  assert.equal(slateOf('active/0001-cart/slates/layout/options.json'), 'active/0001-cart/slates/layout');

  // What is not the stack, broken code and a folder without its entry are problems, which coord check reports.
  writeFileSync(path.join(slate, 'slate.tsx'), "import chart from 'chart.js';\nexport default function Slate() { return <div>{String(chart)}</div>; }\n");
  const refused = await buildSlate(root, slate);
  assert.ok(!refused.ok && /'chart\.js' is not part of Coord's stack/.test(refused.problems[0].text));
  // Nothing from outside the planning folder is built into a slate, by a relative path or an absolute one.
  writeFileSync(path.join(root, '..', 'secret.json'), '{ "key": "x" }');
  for (const from of ['../../../../../secret.json', path.join(root, '..', 'secret.json').split(path.sep).join('/')]) {
    writeFileSync(path.join(slate, 'slate.tsx'), `import secret from '${from}';\nexport default function Slate() { return <div>{secret.key}</div>; }\n`);
    const outside = await buildSlate(root, slate);
    assert.ok(!outside.ok && /not one of the planning folder's files/.test(outside.problems[0].text), JSON.stringify(outside));
  }
  writeFileSync(path.join(slate, 'slate.tsx'), 'export default function Slate() { return <div>; }\n');
  const [checked] = await checkPaths([path.join(slate, 'options.json')]);
  assert.match(checked.errors.join('\n'), /^active\/0001-cart\/slates\/layout\/slate\.tsx:1:\d+: /m);
  const empty = path.join(root, 'active', '0001-cart', 'slates', 'empty');
  mkdirSync(empty);
  writeFileSync(path.join(empty, 'data.json'), '{}');
  const [whole] = await checkPaths([root]);
  assert.match(whole.errors.join('\n'), /active\/0001-cart\/slates\/empty: A slate starts from slate\.tsx/);
});

test('a page from before slates, in pages/ with page.tsx, is a slate: it lists, builds and checks, and its page.json still asks', async t => {
  const { root, slate } = planning(t);
  writeFileSync(path.join(slate, 'slate.tsx'), 'export default function Slate() { return null; }\n');
  const work = path.join(root, 'active', '0001-cart');
  const page = path.join(work, 'pages', 'notes');
  mkdirSync(page, { recursive: true });
  writeFileSync(path.join(page, 'page.tsx'), "import { useChoice } from '@envsemble/coord-page';\nexport default function Page() { useChoice('x'); return <p>Notes</p>; }\n");
  // A page with a slate's name is shadowed by the slate.
  mkdirSync(path.join(work, 'pages', 'layout'));
  writeFileSync(path.join(work, 'pages', 'layout', 'page.tsx'), 'export default function Page() { return <div>; }\n');
  // A slate is a folder that holds a file, as the planning folder's reading has it: not an empty one, nor one with only hidden files.
  mkdirSync(path.join(work, 'slates', 'empty-too'));
  mkdirSync(path.join(work, 'pages', 'hidden'));
  writeFileSync(path.join(work, 'pages', 'hidden', '.keep'), '');
  assert.deepEqual(await listSlates(work), [{ name: 'layout', folder: 'slates/layout' }, { name: 'notes', folder: 'pages/notes' }]);
  const built = await buildSlate(root, page);
  assert.ok(built.ok && built.imports.includes('@envsemble/coord-page'), JSON.stringify(built));
  assert.equal(slateOf('active/0001-cart/pages/notes/data.json'), 'active/0001-cart/pages/notes');

  // What a page waits on its user for, from its page.json, by the slate's folder; the shadowed page's is not read.
  writeFileSync(path.join(page, 'page.json'), '{ "attention": " Pick a layout " }');
  writeFileSync(path.join(work, 'pages', 'layout', 'page.json'), '{ "attention": "Shadowed" }');
  const folders = ['active/0001-cart/slates', 'active/0001-cart/slates/layout', 'active/0001-cart/pages', 'active/0001-cart/pages/notes', 'active/0001-cart/pages/layout', 'other/pages/x'];
  assert.deepEqual(await legacyAttention(root, folders, ['active/0001-cart']), { 'active/0001-cart/pages/notes': 'Pick a layout' });
  // The check builds the page and reads its page.json, but not the shadowed page.
  writeFileSync(path.join(page, 'page.json'), '{ attention: 1 }');
  const [whole] = await checkPaths([root]);
  assert.match(whole.errors.join('\n'), /^active\/0001-cart\/pages\/notes\/page\.json: page\.json is not JSON/m);
  assert.doesNotMatch(whole.errors.join('\n'), /pages\/layout/);
});
