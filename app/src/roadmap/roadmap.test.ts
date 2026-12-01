import test from 'node:test';
import assert from 'node:assert/strict';
import { neighbour, openingScroll, roadmap, type RoadmapNode } from './roadmap.ts';
import { routes, type Box } from './routes.ts';
import type { Work } from '../types.ts';
import type { HandoffLink } from '@envsemble/coord/planning/types';

const own = 'f-own';
const link = (workId: string, more: Partial<HandoffLink> = {}): HandoffLink => ({ projectId: own, project: 'shop', projectName: 'Shop', workId, title: workId, state: 'implementing', outcome: null, ...more });
/** A work item made on `created` (a date in November 2026), with nothing else unless given. */
const work = (id: string, created: number, more: Partial<Work> = {}) => ({
  id, path: 'active/' + id, title: id, location: 'active', design: 'accepted', implementation: 'in_progress',
  created: '2026-11-' + String(created).padStart(2, '0'), updated: null, accepted: null, completed: null, parts: [], partOf: null, ...more,
}) as unknown as Work;
const now = Date.parse('2026-11-30T12:00:00');
const at = (map: ReturnType<typeof roadmap>, key: string) => map.nodes.find(node => node.key === key)!;
/**
 * Every node of this project's work stands whole in one column, clear of its edges: the column of the
 * week it started (today's, from today), or a later one where it follows work that started after it.
 */
function inTheirWeeks(map: ReturnType<typeof roadmap>, nodeWidth = 7) {
  const edges = [...map.weeks.map(week => week.x), map.today, map.later ?? map.width];
  const today = new Date(now).setHours(0, 0, 0, 0);
  for (const node of map.nodes.filter(item => item.kind === 'work' && item.start !== null)) {
    const started = node.start! >= today ? map.weeks.length : map.weeks.filter(week => week.at <= node.start!).length - 1;
    const column = edges.findLastIndex(edge => edge < node.x);
    const follows = map.edges.some(edge => edge.to === node.key);
    assert.ok((follows ? column >= started : column === started) && node.x + nodeWidth < edges[column + 1], node.key + ' stands in its week');
  }
}

test('a chain of handoffs and a work item\'s parts each stay in one lane, in order, joined by edges', () => {
  const map = roadmap([
    work('work-0010', 2, { location: 'archived' }),
    work('work-0015', 3, { continues: [link('work-0010')] }),
    work('work-0016', 4, { continues: [link('work-0015')] }),
    work('work-0005', 2, { parts: ['work-0005-2', 'work-0005-3'] }),
    work('work-0005-2', 2, { partOf: 'work-0005' }),
    // A part made before the part it follows still comes after it.
    work('work-0005-3', 1, { partOf: 'work-0005' }),
  ], own, { now });
  assert.deepEqual(map.edges.map(edge => [edge.from, edge.to, edge.kind]).sort(), [
    ['work-0005', 'work-0005-2', 'part'], ['work-0005-2', 'work-0005-3', 'part'], ['work-0010', 'work-0015', 'handoff'], ['work-0015', 'work-0016', 'handoff'],
  ]);
  for (const chain of [['work-0010', 'work-0015', 'work-0016'], ['work-0005', 'work-0005-2', 'work-0005-3']]) {
    const nodes = chain.map(key => at(map, key));
    assert.equal(new Set(nodes.map(node => node.lane)).size, 1, chain.join(' → ') + ' share a lane');
    // Each starts at least a node and a gap after the one before: nothing overlaps.
    nodes.slice(1).forEach((node, index) => assert.ok(node.x >= nodes[index].x + 8));
  }
  assert.equal(map.lanes, 2);
  // Parts made the same days stretch the axis there, for every lane, rather than sit later than their time.
  const spans = map.weeks.slice(1).map((week, index) => week.x - map.weeks[index].x);
  assert.ok(spans.every(span => span >= 7) && spans.some(span => span > 7));
  assert.ok(map.nodes.findIndex(node => node.key === 'work-0005-3') > map.nodes.findIndex(node => node.key === 'work-0005-2'));
  inTheirWeeks(map);
  assert.equal(at(map, 'work-0010').closed, true);
});

test('unconnected work is placed by its time in the first free lane, and the layout is the same whatever order the work comes in', () => {
  const items = [
    work('work-0001', 2), work('work-0002', 3), work('work-0003', 12),
    // Its first report says when its work started, not when it was made.
    work('work-0004', 2, { statistics: { firstReport: '2026-11-13T09:00:00', lastReport: '2026-11-21T09:00:00' } as Work['statistics'] }),
  ];
  const map = roadmap(items, own, { now });
  // 0001 and 0002 overlap in time, so take two lanes; 0003 starts after 0001 ends and reuses its lane, 0004 after 0002.
  assert.deepEqual(map.nodes.map(node => [node.key, node.lane]), [['work-0001', 0], ['work-0002', 1], ['work-0003', 0], ['work-0004', 1]]);
  inTheirWeeks(map);
  assert.equal(at(map, 'work-0004').end! > at(map, 'work-0004').start!, true);
  assert.deepEqual(roadmap([...items].reverse(), own, { now }), map);
  // With one lane to fill, the axis stretches to take them all in it, in their order.
  const one = roadmap(items, own, { now, lanes: 1 });
  assert.deepEqual(one.nodes.map(node => node.lane), [0, 0, 0, 0]);
  assert.ok(one.nodes.every((node, index) => index === 0 || node.x >= one.nodes[index - 1].x + 8));
  inTheirWeeks(one);
  // The axis starts on a Monday (2 November 2026) and runs past today.
  assert.equal(new Date(map.origin).getDay(), 1);
  assert.ok(map.width > map.today);
  assert.deepEqual(map.counts, { all: 4, open: 4, closed: 0 });
});

test('a handoff with another project\'s work shows that work as a node of its own; open work alone drops the closed and their edges', () => {
  const elsewhere = link('work-0038', { projectId: 'f-envui', project: 'envui', projectName: 'envUI', state: 'closed', outcome: 'complete' });
  const items = [
    work('work-0001', 10, { continues: [elsewhere], continuedIn: [link('work-0002'), link('work-0009', { projectId: 'f-site', project: 'site', projectName: 'Site' })] }),
    work('work-0002', 12, { continues: [link('work-0001')], location: 'archived' }),
  ];
  const map = roadmap(items, own, { now });
  const before = at(map, 'elsewhere:f-envui:work-0038'), after = at(map, 'elsewhere:f-site:work-0009');
  assert.equal(before.kind, 'elsewhere');
  assert.equal(before.link?.projectName, 'envUI');
  assert.deepEqual(map.nodes.map(node => node.key), ['elsewhere:f-envui:work-0038', 'work-0001', 'elsewhere:f-site:work-0009', 'work-0002']);
  // The work it continues sits just before it, in its lane; the work continuing it elsewhere leaves that lane to this project's.
  assert.equal(before.lane, at(map, 'work-0001').lane);
  assert.ok(before.x + 8 <= at(map, 'work-0001').x);
  assert.equal(at(map, 'work-0002').lane, at(map, 'work-0001').lane);
  assert.notEqual(after.lane, at(map, 'work-0001').lane);
  const open = roadmap(items, own, { now, show: 'open' });
  assert.deepEqual(open.nodes.map(node => node.key), ['elsewhere:f-envui:work-0038', 'work-0001', 'elsewhere:f-site:work-0009']);
  assert.equal(open.edges.length, 2);
  assert.deepEqual(open.counts, { all: 2, open: 1, closed: 1 });
});

test('the keys move along a lane, to the nearest node of the lanes above and below, and to the first and last', () => {
  const map = roadmap([work('work-0001', 2), work('work-0002', 3), work('work-0003', 12), work('work-0004', 13)], own, { now });
  assert.equal(neighbour(map, 'work-0001', 'right'), 'work-0003');
  assert.equal(neighbour(map, 'work-0001', 'left'), null);
  assert.equal(neighbour(map, 'work-0003', 'down'), 'work-0004');
  assert.equal(neighbour(map, 'work-0002', 'up'), 'work-0001');
  assert.equal(neighbour(map, 'work-0002', 'down'), null);
  assert.equal(neighbour(map, 'work-0003', 'last'), 'work-0004');
});

test('work nobody has started stands after today, in its order, unless work after it has started', () => {
  const items = [
    work('work-0001', 2, { parts: ['work-0001-2', 'work-0001-3'] }),
    // Made ahead and not started: after today, in their order.
    work('work-0001-2', 3, { partOf: 'work-0001', implementation: 'not_started' }),
    work('work-0001-3', 1, { partOf: 'work-0001', implementation: 'not_started' }),
    // Not started, but the work continuing it has: it stays at its time.
    work('work-0002', 4, { implementation: 'not_started' }),
    work('work-0003', 20, { continues: [link('work-0002')] }),
  ];
  const map = roadmap(items, own, { now });
  assert.deepEqual(map.nodes.filter(node => node.later).map(node => node.key), ['work-0001-2', 'work-0001-3']);
  assert.ok(map.later !== null && map.later > map.today);
  for (const node of map.nodes) assert.equal(node.later, node.x >= map.later!, node.key);
  assert.equal(at(map, 'work-0001-2').start, null);
  assert.equal(at(map, 'work-0001-3').lane, at(map, 'work-0001').lane);
  assert.equal(roadmap(items.slice(3), own, { now }).later, null);
});

test('no edge runs under a node it does not join', () => {
  // A busy project: fan-outs and chains across lanes, with work between their ends.
  const items = [
    work('work-0004', 1, { continuedIn: [] }),
    ...Array.from({ length: 14 }, (_, index) => work('work-00' + String(10 + index), 2 + index % 6)),
    work('work-0030', 9, { continues: [link('work-0004')] }),
    work('work-0031', 12, { continues: [link('work-0004'), link('work-0012')] }),
    work('work-0032', 16, { continues: [link('work-0004'), link('work-0030')] }),
    work('work-0033', 17, { continues: [link('work-0031')], parts: ['work-0033-2'] }),
    work('work-0033-2', 17, { partOf: 'work-0033' }),
  ];
  for (const lanes of [Infinity, 3]) {
    const map = roadmap(items, own, { now, dayWidth: 32, nodeWidth: 208, gap: 28, lanes });
    const geometry = { top: 24, pitch: 76, height: 56 };
    const boxOf = (node: RoadmapNode): Box => {
      const top = geometry.top + node.lane * geometry.pitch;
      return { left: node.x, right: node.x + 208, top, bottom: top + 56, middle: top + 28 };
    };
    const drawn = routes(map.nodes, map.edges, boxOf, geometry);
    assert.equal(drawn.length, map.edges.length);
    assert.ok(drawn.some(route => route.points.length > 2), 'some edges bend');
    for (const { edge, points } of drawn) {
      for (const node of map.nodes) {
        if (node.key === edge.from || node.key === edge.to) continue;
        const box = boxOf(node);
        points.slice(1).forEach((point, index) => {
          const before = points[index];
          const crosses = Math.max(before.x, point.x) > box.left && Math.min(before.x, point.x) < box.right && Math.max(before.y, point.y) > box.top && Math.min(before.y, point.y) < box.bottom;
          assert.ok(!crosses, edge.from + ' → ' + edge.to + ' runs under ' + node.key);
        });
      }
    }
  }
});

test("the canvas opens at its end, or a little back where that leaves no node's edge washed out at its start", () => {
  // A view 500 wide with fades of 20, scrolling as far as 660.4; positions are fractional, as time is.
  const end = 660.4, view = 500, fade = 20;
  assert.equal(openingScroll([{ left: 700.2, right: 900.2 }, { left: 930.7, right: 1100.7 }], end, view, fade), end, 'the start is clear');
  // The node from 670.3 is cut by less than a fade; at 650 it starts clear of it, and the newest stays clear of the far fade.
  assert.equal(openingScroll([{ left: 670.3, right: 870.3 }, { left: 900.3, right: 1100.3 }], end, view, fade), 650);
  // A node ending at 670.6 ends under the fade; at 650 it ends past it (rounding to 651 would leave it washed).
  assert.equal(openingScroll([{ left: 470.6, right: 670.6 }, { left: 900.5, right: 1100.5 }], end, view, fade), 650);
  // Ending at 1150.2, the newest would run under the far fade going back: the end.
  assert.equal(openingScroll([{ left: 670.3, right: 870.3 }, { left: 900.3, right: 1150.2 }], end, view, fade), end);
  // The node from 640.5 would need more than a fade back: the end.
  assert.equal(openingScroll([{ left: 640.5, right: 840.5 }, { left: 900.3, right: 1100.3 }], end, view, fade), end);
  assert.equal(openingScroll([{ left: 0, right: 200 }], -40, view, fade), 0, 'a canvas narrower than its view');
});
