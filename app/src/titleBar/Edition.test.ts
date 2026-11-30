import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditionMark, editionOf } from './Edition.tsx';

test('the title bar names the edition over its sky: Dev for Coord Dev (a button, its menu), Nightly for a nightly, Stable otherwise', () => {
  const mark = (dev: boolean, version: string) => renderToStaticMarkup(createElement(EditionMark, { info: { dev, version }, shown: editionOf({ dev, version }), onShow: () => {}, run: () => {} }));
  // The Dev name is the button of its menu.
  assert.match(mark(true, '0.9.0'), /<button[^>]*aria-label="Coord Dev"[^>]*aria-haspopup="menu"[^>]*>.*>Dev</);
  assert.match(mark(false, '0.9.1-nightly.20261114.42'), /data-edition="nightly".*>Nightly</);
  assert.match(mark(false, '0.9.0'), /data-edition="stable".*>Stable</);
});
