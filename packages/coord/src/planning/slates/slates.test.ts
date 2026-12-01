import test from 'node:test';
import assert from 'node:assert/strict';
import { slateAsks, titleIn } from './slates.ts';

test('a slate asks through its work item\'s state; a page.json from before slates asks only while the state names no slate', () => {
  const slates = (work: string) => [{ name: 'layout', path: work + '/slates/layout' }, { name: 'notes', path: work + '/pages/notes' }];
  const legacy = { 'active/0001-cart/pages/notes': 'Read the notes', 'active/0002-shop/pages/notes': 'Check the totals' };
  const asks = slateAsks([
    { path: 'active/0001-cart', state: { kind: 'your_turn', note: 'Pick a layout', slate: 'layout' }, slates: slates('active/0001-cart') },
    { path: 'active/0002-shop', state: { kind: 'working', note: null }, slates: slates('active/0002-shop') },
  ], legacy);
  // The state's ask replaces what the old page.json asked; work whose state names no slate keeps it.
  assert.deepEqual(asks, { 'active/0001-cart/slates/layout': 'Pick a layout', 'active/0002-shop/pages/notes': 'Check the totals' });
  // A state that names a slate the work item no longer has asks nowhere.
  assert.deepEqual(slateAsks([{ path: 'active/0001-cart', state: { kind: 'your_turn', note: 'Pick', slate: 'gone' }, slates: slates('active/0001-cart') }], legacy), {});
});

test('a slate names itself with a string it exports as its title; anything else gives it none', () => {
  assert.equal(titleIn("import x from 'y';\n\nexport const title = 'Choosing a saved card';\nexport default function A() {}"), 'Choosing a saved card');
  assert.equal(titleIn('export const title: string = "Rates, by \\"brand\\"";'), 'Rates, by "brand"');
  for (const source of ['export const title = `Built ${when}`;', 'export const title = name;', "const title = 'Not exported';", '']) assert.equal(titleIn(source), null, source);
});
