import test from 'node:test';
import assert from 'node:assert/strict';
import { diagramRows, slateAsks } from './shelf.ts';
import type { DiagramEntry } from '../types.ts';

test('the slate asked about is the work item\'s, by folder; a diagram\'s versions are one card', () => {
  const asks = slateAsks({ path: 'active/0001', slates: [{ name: 'card-picker', path: 'active/0001/slates/card-picker', title: 'Choosing a saved card' }] }, { attention: { 'active/0001/slates/card-picker': 'Pick a layout', 'active/0001/slates/card-picker/sub': 'no', 'active/0002/slates/other': 'no' } });
  assert.deepEqual(asks, [{ folder: 'active/0001/slates/card-picker', name: 'card-picker', title: 'Choosing a saved card', text: 'Pick a layout' }]);
  const entry = (path: string, role: string, family: string | null, more = {}) => ({ path, title: path.replace('.puml', ''), role, family, capturedAt: null, valid: true, ...more }) as unknown as DiagramEntry;
  const rows = diagramRows([
    entry('proposal.puml', 'proposal', 'capture.puml', { title: 'Shop · proposed' }), entry('alone.puml', 'diagram', null), entry('capture.puml', 'capture', 'capture.puml', { title: 'Shop · captured' }),
    entry('broken.puml', 'proposal', 'capture.puml', { valid: false }), entry('case.puml', 'scenario', null),
  ]);
  // A diagram's versions are one card, named by the start their titles share, opening its latest capture.
  assert.deepEqual(rows.map(row => [row.name, row.path, row.layer]), [['Shop', 'capture.puml', '2 versions'], ['alone', 'alone.puml', null], ['broken', 'broken.puml', null], ['case', 'case.puml', 'Scenario']]);
  assert.deepEqual(rows[0].paths, ['capture.puml', 'proposal.puml']);
  assert.deepEqual(rows[0].versions, ['Captured', 'Proposal']);
});
