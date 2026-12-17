// The groups a diagram is laid out in, and the grouped layout: packages are
// groups, groups are otherwise found from the relations with a hierarchy kept
// whole, and the groups sit apart with the relations between them routed.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const coord = require("../lib/index.cjs");
const { layoutGroups } = require("../lib/layout/groups.cjs");
const { validateDiagram } = require("../lib/layout/validateDiagram.cjs");

const classes = (ids, namespaces = {}) =>
  new Map(ids.map((id) => [id, { id, namespace: namespaces[id] }]));
const relation = (sourceId, targetId, extra = {}) => ({
  sourceId,
  targetId,
  ...extra,
});
// Two triangles of associations, a dependency between them, each with a tail.
const IDS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const RELATIONS = [
  relation("A", "B"),
  relation("B", "C"),
  relation("A", "C"),
  relation("C", "D"),
  relation("E", "F"),
  relation("F", "G"),
  relation("E", "G"),
  relation("G", "H"),
  relation("D", "E", { stereotype: "dependency" }),
];
const members = (groups) => groups.map((g) => g.members);

test("a diagram groups by its packages, else by its relations with a hierarchy kept whole; a small one is one group", () => {
  assert.deepEqual(
    members(layoutGroups({ names: IDS }, classes(IDS), RELATIONS, [])),
    [
      ["A", "B", "C", "D"],
      ["E", "F", "G", "H"],
    ],
  );
  // Two subtypes of G, related to nothing else, stay in G's group; a lone
  // element goes in a group of its own.
  const more = [...IDS, "X", "Y", "Z"];
  const generalizations = ["X", "Y"].map((id) => ({
    specificId: id,
    generalId: "G",
  }));
  const groups = layoutGroups(
    { names: more },
    classes(more),
    RELATIONS,
    generalizations,
  );
  assert(
    groups.some((g) => ["G", "X", "Y"].every((id) => g.members.includes(id))),
  );
  assert(groups.some((g) => g.members.join() === "Z"));
  // Packages are the groups, named; an element outside them is left out of all.
  const packaged = layoutGroups(
    { names: IDS },
    classes(IDS, { A: "Sales", B: "Sales", E: "Billing" }),
    RELATIONS,
    [],
  );
  assert.deepEqual(
    packaged.map((g) => [g.name, g.members]),
    [
      ["Sales", ["A", "B"]],
      ["Billing", ["E"]],
    ],
  );
  assert.deepEqual(
    layoutGroups({ names: IDS.slice(0, 6) }, classes(IDS), RELATIONS, []),
    [],
  );
  // A type every element uses would draw many lines between groups: the
  // diagram stays in one piece.
  const hub = [...IDS, "Money"];
  const uses = IDS.map((id) =>
    relation(id, "Money", { stereotype: "dependency" }),
  );
  assert.deepEqual(
    layoutGroups({ names: hub }, classes(hub), [...RELATIONS, ...uses], []),
    [],
  );
});

test("a grouped diagram draws its packages apart, with the relations between them routed and its geometry valid", async () => {
  const text = `@startuml
title Shop
package Sales {
  class Customer
  class Order
  class Line
}
package Billing {
  class Invoice
  class Payment
  class Refund
}
class Audit
Customer "1" -- "0..*" Order
Order "1" *-- "1..*" Line
Invoice "1" -- "0..*" Payment
Payment "1" -- "0..*" Refund
Order "1" -- "0..1" Invoice : billed by
Audit ..> Payment
@enduml
`;
  const { prepared } = await coord.prepareDiagrams({
    files: [{ path: "shop.puml", text }],
  });
  const { payload, model } = prepared.get("shop.puml");
  const scene = payload.views[0].diagram;
  validateDiagram(scene, model);
  assert.deepEqual(
    scene.packages.map((p) => p.name),
    ["Sales", "Billing"],
  );
  const [sales, billing] = scene.packages;
  const inside = (box, n) =>
    n.x >= box.x &&
    n.y >= box.y &&
    n.x + n.width <= box.x + box.width &&
    n.y + n.height <= box.y + box.height;
  const nodes = new Map(scene.nodes.map((n) => [n.id, n]));
  for (const id of ["Customer", "Order", "Line"])
    assert(inside(sales, nodes.get(id)), id);
  // The packages stand well apart.
  const gap = Math.max(
    billing.x - (sales.x + sales.width),
    sales.x - (billing.x + billing.width),
    billing.y - (sales.y + sales.height),
    sales.y - (billing.y + billing.height),
  );
  assert(gap >= 60, `packages ${gap} apart`);
  // The relation between them is routed, and labelled.
  const billed = scene.edges.find(
    (e) => e.source === "Order" && e.target === "Invoice",
  );
  assert(billed.paths[0].startsWith("M"));
  assert(billed.labels.some((l) => l.text === "billed by" && l.x > 0));
  // No line runs through a box that is neither of its ends.
  for (const e of scene.edges) {
    const p = (e.paths[0].match(/-?[\d.]+/g) || []).map(Number);
    for (let i = 2; i + 1 < p.length; i += 2)
      for (const n of scene.nodes)
        if (n.id !== e.source && n.id !== e.target)
          assert(
            !(
              Math.max(p[i - 2], p[i]) > n.x + 2 &&
              Math.min(p[i - 2], p[i]) < n.x + n.width - 2 &&
              Math.max(p[i - 1], p[i + 1]) > n.y + 2 &&
              Math.min(p[i - 1], p[i + 1]) < n.y + n.height - 2
            ),
            `${e.id} runs through ${n.id}`,
          );
  }
  // Folded, each package is one box listing its elements, and the relations
  // between two packages one line.
  const folded = scene.folded;
  assert.deepEqual(folded.nodes.map((n) => n.id).sort(), [
    "Audit",
    "package:Billing",
    "package:Sales",
  ]);
  assert.deepEqual(folded.nodes.find((n) => n.id === "package:Sales").members, [
    "Customer",
    "Order",
    "Line",
  ]);
  const between = folded.edges.filter(
    (e) =>
      [e.source, e.target].sort().join() === "package:Billing,package:Sales",
  );
  assert.equal(between.length, 1);
  // It says how many relations it stands for, for the change it takes.
  assert.equal(
    between[0].folded,
    Number(between[0].name.match(/^(\d+) relations$/)?.[1] ?? 1),
  );
  assert(between[0].paths[0].startsWith("M"));
  // An element moved away takes its package's region with it.
  const { arrangeScene } = require("../src/canvas/arrange.mjs");
  const customer = nodes.get("Customer");
  const moved = arrangeScene(scene, {
    Customer: [customer.x + sales.width + 200, customer.y + 400],
  });
  const region = moved.packages.find((p) => p.name === "Sales");
  assert(
    inside(
      region,
      moved.nodes.find((n) => n.id === "Customer"),
    ),
  );
  assert(region.width > sales.width);
});

test("a small diagram's packages are drawn too", async () => {
  const { prepared } = await coord.prepareDiagrams({
    files: [
      {
        path: "small.puml",
        text: "@startuml\npackage A {\n  class One\n}\npackage B {\n  class Two\n}\nOne --> Two\n@enduml\n",
      },
    ],
  });
  const scene = prepared.get("small.puml").payload.views[0].diagram;
  assert.deepEqual(
    scene.packages.map((p) => p.name),
    ["A", "B"],
  );
});
