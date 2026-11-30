// What the page repeats of a link to work.
import test from 'node:test';
import assert from 'node:assert/strict';
import { linkOfFragment } from '../../packages/coord/src/planning/work/links.ts';
import { shownName } from './shown.ts';

test('the page shows a plain project with its number, and only the number of any other', () => {
  assert.equal(shownName(linkOfFragment('#coord/0049-1')!.name), 'coord#0049-1');
  assert.equal(shownName(linkOfFragment('#envUI.next/0032')!.name), 'envUI.next#0032-1');
  // A link anyone writes: a sentence as the project, and a `#` inside it.
  assert.equal(shownName(linkOfFragment('#Your%20account%20is%20suspended/0001')!.name), '#0001-1');
  assert.equal(shownName(linkOfFragment('#evil%23Call%20555%200100/0001-2')!.name), '#0001-2');
});
