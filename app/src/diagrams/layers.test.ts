import test from 'node:test';
import assert from 'node:assert/strict';
import { familyLayers, historyLabels, stepLayer } from './layers.ts';
import { shortDate } from '../ui/format.ts';

test('a family is one diagram: its first capture, later captures by date, then proposals by title; [ and ] wrap round', () => {
  const entry = (path: string, role: string, family: string | null, capturedAt: string | null = null, valid = true) => ({ path, title: path.replace('.puml', ''), role, family, capturedAt, valid });
  const diagrams = [
    entry('split.puml', 'proposal', 'now.puml'),
    entry('later.puml', 'capture', 'now.puml', '2026-11-12T10:00:00Z'),
    entry('now.puml', 'capture', 'now.puml', '2026-11-01T10:00:00Z'),
    entry('broken.puml', 'proposal', 'now.puml', null, false),
    entry('alone.puml', 'diagram', null),
    entry('merge.puml', 'proposal', 'now.puml'),
  ];
  const layers = familyLayers(diagrams, 'split.puml');
  assert.deepEqual(layers.map(layer => layer.path), ['now.puml', 'later.puml', 'merge.puml', 'split.puml']);
  assert.deepEqual(layers.map(layer => layer.kind), ['capture', 'capture', 'proposal', 'proposal']);
  assert.equal(layers[0].label, shortDate('2026-11-01T10:00:00Z'));
  assert.deepEqual(layers.slice(2).map(layer => layer.label), ['Merge', 'Split']);
  assert.deepEqual(familyLayers(diagrams, 'alone.puml'), []);
  // Captures of one day are told apart by their time, and of one minute by their order.
  const sameDay = familyLayers([...diagrams, entry('evening.puml', 'capture', 'now.puml', '2026-11-12T18:00:00Z'), entry('again.puml', 'capture', 'now.puml', '2026-11-12T10:00:30Z')], 'now.puml');
  const labels = sameDay.filter(layer => layer.kind === 'capture').slice(1).map(layer => layer.label);
  assert.equal(new Set(labels).size, 3);
  // Of one title, by their files' names.
  const sameTitle = familyLayers([diagrams[2], { ...entry('x/before.puml', 'capture', 'now.puml', '2026-11-12T10:00:00Z'), title: 'Schema' }, { ...entry('x/after.puml', 'capture', 'now.puml', '2026-11-12T10:00:20Z'), title: 'Schema' }], 'now.puml');
  assert.deepEqual(sameTitle.slice(1).map(layer => layer.label), ['Before', 'After']);
  assert.equal(stepLayer(layers, 'split.puml', 1), 'now.puml');
  assert.equal(stepLayer(layers, 'now.puml', -1), 'split.puml');
  assert.equal(stepLayer(layers, 'later.puml', 1), 'merge.puml');
});

test("a model's history names a capture by its date and a proposal by what sets it apart, each with its work item", () => {
  const capture = { workId: 'work-0001', workTitle: 'Orders', path: 'a.puml', title: 'Orders', role: 'capture' as const, capturedAt: '2026-11-01T10:00:00Z', parent: null, leaf: false, copies: [] };
  const parent = { workId: 'work-0001', path: 'a.puml' };
  const proposal = (workId: string, path: string, title: string, leaf: boolean) => ({ workId, workTitle: 'Orders', path, title, role: 'proposal' as const, capturedAt: null, parent, leaf, copies: [] });
  const labels = historyLabels([capture, proposal('work-0001', 'b.puml', 'Orders split', true), proposal('work-0002', 'c.puml', 'Orders merged', false)]).map(item => item.label);
  assert.deepEqual(labels, [shortDate(capture.capturedAt) + ' · #0001-1', 'Split, not built · #0001-1', 'Merged · #0002-1']);
});
