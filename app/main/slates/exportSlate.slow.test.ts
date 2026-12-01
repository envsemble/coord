import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSlateStack } from './slateStack.ts';
import { exportPolicy, exportSlate } from './exportSlate.ts';

test('a slate exports as one HTML file that fetches nothing: its build, the stack it imports and what it read, inline', async t => {
  const directory = mkdtempSync(path.join(tmpdir(), 'coord-slate-export-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const stack = path.join(directory, 'stack');
  await buildSlateStack(stack);
  // A slate's build as its host makes it: one CommonJS module requiring the stack.
  const code = [
    "const { jsx } = require('react/jsx-runtime');",
    "const { Button } = require('@envsemble/envui');",
    "const { IconAdd } = require('@envsemble/envui/icons/Add');",
    "const { useChoice } = require('@envsemble/coord-slate');",
    "module.exports.default = function Slate() { const layout = useChoice('layout'); return jsx(Button, { start: jsx(IconAdd, {}), children: 'Layout: ' + layout.value }); };",
    '//# sourceMappingURL=data:application/json;base64,c2VjcmV0',
  ].join('\n');
  const html = await exportSlate(stack, {
    slate: { name: 'card-picker', title: 'Card picker', folder: 'active/0001-cart/slates/card-picker', work: { id: 'work-0001', title: 'Cart', path: 'active/0001-cart' }, project: { id: 'f-' + 'a'.repeat(32), name: 'Shop' } },
    build: { code, css: '.picker { color: red; }', imports: ['@envsemble/coord-slate', '@envsemble/envui', '@envsemble/envui/icons/Add', 'react/jsx-runtime'] },
    files: { 'active/0001-cart/slates/card-picker/choices.json': '{ "layout": { "value": "tiles" } }' },
    diagrams: {}, exportedAt: '2026-12-01T10:00:00.000Z',
  });

  // One file: nothing it names is outside it, and its policy lets it fetch nothing.
  assert.match(html, /^<!doctype html>/);
  assert.ok(html.includes(`content="${exportPolicy}"`) && exportPolicy.startsWith("default-src 'none'"));
  assert.doesNotMatch(html, /<link\b|\ssrc=|\shref=|@import/i);
  const styles = /<style>([^]*)<\/style>/.exec(html)![1];
  for (const address of styles.match(/url\(\s*["']?[^"')\s]{0,12}/g) ?? []) assert.match(address, /url\(\s*["']?data:/, address);
  assert.equal(html.split(/<\/script>/i).length - 1, 2, 'its data and the one script that runs it, which nothing in it ends early');
  // The slate's build and what it read are carried, without the source map of its sources.
  const data = JSON.parse(Buffer.from(/<script type="application\/json" id="coord-slate-data">([^<]*)<\/script>/.exec(html)![1], 'base64').toString('utf8'));
  assert.match(data.code, /Layout: /);
  assert.doesNotMatch(data.code, /sourceMappingURL/);
  assert.deepEqual(Object.keys(data.files), ['active/0001-cart/slates/card-picker/choices.json']);
  assert.match(html, /\.picker\s*\{\s*color: red;?\s*\}/);
  // envUI's styles once, though envUI, its icons and the runtime each bring them.
  assert.equal(styles.split('html.env-theme>body{margin:0}').length - 1, 1);
  // Only the icons it imports: envUI's thousands of others stay out.
  assert.ok(html.length < 3_000_000, `${Math.round(html.length / 1000)} kB`);

  // What an exported slate can't carry yet is refused, not exported broken.
  await assert.rejects(exportSlate(stack, { ...JSON.parse(JSON.stringify({ slate: data.slate, files: {}, diagrams: {}, exportedAt: data.exportedAt })), build: { code, css: '', imports: ['@envsemble/envui/diff'] } }), /can't carry yet/);
});
