import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditionMark, editionOf } from './Edition.tsx';

test('the title bar names the edition: Dev for Coord Dev (a button, its menu), Nightly for a nightly, and a stable release as Coord alone', () => {
  const mark = (dev: boolean, version: string) => renderToStaticMarkup(createElement(EditionMark, { info: { dev, version }, shown: editionOf({ dev, version }), onShow: () => {}, run: () => {} }));
  // The Dev name is the button of its menu.
  assert.match(mark(true, '0.9.0'), /<button[^>]*aria-haspopup="menu"[^>]*>.*>Coord<.*>Dev</);
  assert.match(mark(false, '0.9.1-nightly.20261114.42'), /data-edition="nightly".*>Nightly</);
  assert.match(mark(false, '0.9.0'), /data-edition="stable"/);
  assert.doesNotMatch(mark(false, '0.9.0'), /Stable|edition-label/);
});
