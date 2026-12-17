import test from 'node:test';
import assert from 'node:assert/strict';
import { neighbour, roadmap, roadmapOf, timeY, yTime, type RoadmapNode } from './roadmap.ts';
import { routes, type Box } from './routes.ts';
import { clampCamera, openingCamera, padding, zoomAbout, zoomLimits } from './camera.ts';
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
 * Every node of this project's work stands whole in one week, clear of its ends: the week
 * it started (today's, from today), or a later one where it follows work that started after it.
 */
function inTheirWeeks(map: ReturnType<typeof roadmap>, nodeHeight = 7) {
  const edges = [...map.weeks.map(week => week.y), map.today, map.later ?? map.height];
  const today = new Date(now).setHours(0, 0, 0, 0);
  for (const node of map.nodes.filter(item => item.kind === 'work' && item.start !== null)) {
    const started = node.start! >= today ? map.weeks.length : map.weeks.filter(week => week.at <= node.start!).length - 1;
    const week = edges.findLastIndex(edge => edge < node.y);
    const follows = map.edges.some(edge => edge.to === node.key);
    assert.ok((follows ? week >= started : week === started) && node.y + nodeHeight < edges[week + 1], node.key + ' stands in its week');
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
    nodes.slice(1).forEach((node, index) => assert.ok(node.y >= nodes[index].y + 8));
  }
  assert.equal(map.lanes, 2);
  // Parts made the same days stretch time there, for every lane, rather than sit later than their time.
  const spans = map.weeks.slice(1).map((week, index) => week.y - map.weeks[index].y);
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
  // With one lane to fill, time stretches to take them all in it, in their order.
  const one = roadmap(items, own, { now, lanes: 1 });
  assert.deepEqual(one.nodes.map(node => node.lane), [0, 0, 0, 0]);
  assert.ok(one.nodes.every((node, index) => index === 0 || node.y >= one.nodes[index - 1].y + 8));
  inTheirWeeks(one);
  // Its time line, read both ways, puts each week's Monday at its date, even where time stretched.
  for (const week of one.weeks) assert.ok(Math.abs(timeY(one, week.at) - week.y) < 1e-9 && Math.abs(yTime(one, week.y) - week.at) < 1);
  // The time line starts on a Monday (2 November 2026) and runs past today.
  assert.equal(new Date(map.origin).getDay(), 1);
  assert.ok(map.height > map.today);
  assert.deepEqual(map.counts, { all: 4, open: 4, closed: 0 });
});

test('a handoff with another project\'s work shows that work as a node of its own, or joins the two when both are shown; open work alone drops the closed and their edges', () => {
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
  // The work it continues sits just above it, in its lane; the work continuing it elsewhere leaves that lane to this project's.
  assert.equal(before.lane, at(map, 'work-0001').lane);
  assert.ok(before.y + 8 <= at(map, 'work-0001').y);
  assert.equal(at(map, 'work-0002').lane, at(map, 'work-0001').lane);
  assert.notEqual(after.lane, at(map, 'work-0001').lane);
  const open = roadmap(items, own, { now, show: 'open' });
  assert.deepEqual(open.nodes.map(node => node.key), ['elsewhere:f-envui:work-0038', 'work-0001', 'elsewhere:f-site:work-0009']);
  assert.equal(open.edges.length, 2);
  assert.deepEqual(open.counts, { all: 2, open: 1, closed: 1 });
  // Shown with that project's work, each keeps its own work apart, and the handoff joins their nodes.
  const both = roadmapOf([{ projectId: own, work: items }, { projectId: 'f-site', work: [work('work-0001', 11), work('work-0009', 13)] }], { now });
  assert.deepEqual(both.nodes.map(node => node.key).sort(), ['elsewhere:f-envui:work-0038', 'f-own/work-0001', 'f-own/work-0002', 'f-site/work-0001', 'f-site/work-0009']);
  assert.ok(both.edges.some(edge => edge.from === 'f-own/work-0001' && edge.to === 'f-site/work-0009' && edge.kind === 'handoff'));
});

test('the keys move up and down a lane, to the nearest node of the lanes left and right, and to the first and last', () => {
  const map = roadmap([work('work-0001', 2), work('work-0002', 3), work('work-0003', 12), work('work-0004', 13)], own, { now });
  assert.equal(neighbour(map, 'work-0001', 'down'), 'work-0003');
  assert.equal(neighbour(map, 'work-0001', 'up'), null);
  assert.equal(neighbour(map, 'work-0003', 'right'), 'work-0004');
  assert.equal(neighbour(map, 'work-0002', 'left'), 'work-0001');
  assert.equal(neighbour(map, 'work-0002', 'right'), null);
  assert.equal(neighbour(map, 'work-0003', 'last'), 'work-0004');
});

test('work nobody has started stands below today, in its order, unless work after it has started', () => {
  const items = [
    work('work-0001', 2, { parts: ['work-0001-2', 'work-0001-3'] }),
    // Made ahead and not started: below today, in their order.
    work('work-0001-2', 3, { partOf: 'work-0001', implementation: 'not_started' }),
    work('work-0001-3', 1, { partOf: 'work-0001', implementation: 'not_started' }),
    // Not started, but the work continuing it has: it stays at its time.
    work('work-0002', 4, { implementation: 'not_started' }),
    work('work-0003', 20, { continues: [link('work-0002')] }),
  ];
  const map = roadmap(items, own, { now });
  assert.deepEqual(map.nodes.filter(node => node.later).map(node => node.key), ['work-0001-2', 'work-0001-3']);
  assert.ok(map.later !== null && map.later > map.today);
  for (const node of map.nodes) assert.equal(node.later, node.y >= map.later!, node.key);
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
    const map = roadmap(items, own, { now, dayHeight: 32, nodeHeight: 56, gap: 28, lanes });
    const geometry = { left: 24, pitch: 248, width: 208 };
    const boxOf = (node: RoadmapNode): Box => {
      const left = geometry.left + node.lane * geometry.pitch;
      return { left, right: left + 208, top: node.y, bottom: node.y + 56, center: left + 104 };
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

test('the camera zooms from the whole roadmap to as wide as the canvas, about the pointer, and opens at the newest end', () => {
  const content = { width: 1000, height: 4000 }, view = { width: 800, height: 600 };
  // Never wider than the canvas (nor past 100%), never smaller than the whole roadmap's height.
  const { min, max } = zoomLimits(content, view);
  assert.ok(Math.abs(max - (800 - 2 * padding) / 1000) < 1e-9 && Math.abs(min - (600 - 2 * padding) / 4000) < 1e-9);
  assert.equal(zoomLimits({ width: 300, height: 200 }, view).max, 1);
  // Zooming keeps the point under the pointer where it is.
  const zoomed = zoomAbout({ y: -1000, scale: 0.5 }, 0.25, 300);
  assert.equal((300 - zoomed.y) / zoomed.scale, (300 + 1000) / 0.5);
  // Panned past an end, it stops with that end a padding in; zoomed all the way out, the roadmap is centred.
  assert.equal(clampCamera({ y: 500, scale: max }, content, view).y, padding);
  assert.equal(clampCamera({ y: -1e6, scale: max }, content, view).y, 600 - padding - 4000 * max);
  const whole = clampCamera({ y: 0, scale: 0.01 }, content, view);
  assert.equal(whole.scale, min);
  assert.ok(Math.abs(whole.y - padding) < 1e-9);
  // It opens at its widest at its end; where that would put today above a third of the way down, today stands there.
  assert.deepEqual(openingCamera(content, view, 3900), { y: 600 - padding - 4000 * max, scale: max });
  assert.equal(openingCamera(content, view, 2000).y, 200 - 2000 * max);
});
