import test from 'node:test';
import assert from 'node:assert/strict';
import { diagramRows, slateAsks } from './shelf.ts';
import type { DiagramEntry } from '../types.ts';

test('the slate asked about is the work item\'s, by folder; a diagram\'s layers follow its first file, each named', () => {
  const asks = slateAsks({ path: 'active/0001', slates: [{ name: 'card-picker', path: 'active/0001/slates/card-picker', title: 'Choosing a saved card' }] }, { attention: { 'active/0001/slates/card-picker': 'Pick a layout', 'active/0001/slates/card-picker/sub': 'no', 'active/0002/slates/other': 'no' } });
  assert.deepEqual(asks, [{ folder: 'active/0001/slates/card-picker', name: 'card-picker', title: 'Choosing a saved card', text: 'Pick a layout' }]);
  const entry = (path: string, role: string, family: string | null, more = {}) => ({ path, title: path.replace('.puml', ''), role, family, capturedAt: null, valid: true, ...more }) as unknown as DiagramEntry;
  const rows = diagramRows([
    entry('proposal.puml', 'proposal', 'capture.puml', { title: 'Shop · proposed' }), entry('alone.puml', 'diagram', null), entry('capture.puml', 'capture', 'capture.puml', { title: 'Shop · captured' }),
    entry('broken.puml', 'proposal', 'capture.puml', { valid: false }), entry('case.puml', 'scenario', null),
  ]);
  assert.deepEqual(rows.map(row => [row.path, row.layer]), [['capture.puml', 'Captured'], ['proposal.puml', 'Proposal'], ['alone.puml', null], ['broken.puml', null], ['case.puml', 'Scenario']]);
  // A later layer is nested under the first, named without the start their titles share, as a name; the first by that start.
  assert.deepEqual(rows.slice(0, 2).map(row => [row.name, row.nested]), [['Shop', false], ['Proposed', true]]);
});
