const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const { transformSync } = require("esbuild");
const { renderSVG } = require("../lib/render/renderSVG.cjs");
const { validateDiagram } = require("../lib/layout/validateDiagram.cjs");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { loadComponents } = require("./loadComponents.cjs");

const code = transformSync(
  fs.readFileSync(path.join(__dirname, "../src/canvas/interaction.js"), "utf8"),
  { format: "cjs" },
).code;
const context = vm.createContext({ module: { exports: {} } });
new vm.Script(code).runInContext(context);
const { focusedElements, elementClass } = context.module.exports;
const graph = {
  nodes: ["A", "B", "C", "D"].map((id) => ({ id })),
  edges: [
    { id: "AB", source: "A", target: "B" },
    { id: "AB2", source: "A", target: "B" },
    { id: "BC", source: "B", target: "C" },
    { id: "CD", source: "C", target: "D" },
  ],
};

test("relation focus isolates exactly two ends and one edge, including parallel edges", () => {
  const focus = focusedElements(graph, { kind: "edge", id: "AB" });
  assert.deepEqual([...focus.nodes].sort(), ["A", "B"]);
  assert.deepEqual([...focus.edges], ["AB"]);
});
test("node focus reveals one hop and does not leak into neighbors' other edges", () => {
  const focus = focusedElements(graph, { kind: "node", id: "B" });
  assert.deepEqual([...focus.nodes].sort(), ["A", "B", "C"]);
  assert.deepEqual([...focus.edges].sort(), ["AB", "AB2", "BC"]);
  assert.equal(focusedElements(graph, null), null);
  assert.equal(focusedElements(graph, { kind: "edge", id: "missing" }), null);
  // A base type drawn without its lines shows its subtypes, and they it.
  const based = {
    ...graph,
    nodes: [...graph.nodes, { id: "Base" }, { id: "E", bases: ["Base"] }],
  };
  const base = focusedElements(based, { kind: "node", id: "Base" });
  assert.deepEqual([...base.nodes].sort(), ["Base", "E"]);
  const sub = focusedElements(based, { kind: "node", id: "E" });
  assert.deepEqual([...sub.nodes].sort(), ["Base", "E"]);
});

test("the active entity has a distinct outline state from its connected entities", () => {
  const selected = { kind: "node", id: "B" };
  const focus = focusedElements(graph, selected);
  assert.equal(
    elementClass("node", "B", focus, selected),
    "diagram-element node highlighted primary selected",
  );
  assert.equal(
    elementClass("node", "A", focus, selected),
    "diagram-element node highlighted",
  );
  const hover = focusedElements(graph, { kind: "node", id: "A" });
  assert.match(elementClass("node", "A", hover, selected), /primary/);
  assert(!elementClass("node", "B", hover, selected).includes("primary"));
  const relation = focusedElements(graph, { kind: "edge", id: "AB" });
  assert(!elementClass("node", "A", relation, selected).includes("primary"));
  assert(!elementClass("node", "B", relation, selected).includes("primary"));
});

function diagramFixture() {
  return {
    key: "example",
    title: "Example",
    width: 420,
    height: 100,
    initialFocus: [],
    nodes: [
      {
        id: "A",
        name: "Order",
        stereotype: "",
        x: 10,
        y: 10,
        width: 100,
        height: 70,
        attributes: [],
      },
      {
        id: "B",
        name: "Item <Draft>",
        stereotype: "kind",
        x: 300,
        y: 10,
        width: 100,
        height: 70,
        attributes: [],
      },
    ],
    edges: [
      {
        id: "contains",
        type: "association",
        source: "A",
        target: "B",
        sourceName: "Order",
        targetName: "Item <Draft>",
        name: "contains",
        stereotype: "",
        sourceMultiplicity: "1",
        targetMultiplicity: "0..*",
        paths: ["M110 50 L300 50"],
        labels: [
          {
            id: "source",
            kind: "source",
            nodeId: "A",
            text: "1",
            x: 120,
            y: 19,
            width: 26,
            height: 24,
          },
          {
            id: "target",
            kind: "target",
            nodeId: "B",
            text: "0..*",
            x: 246,
            y: 19,
            width: 44,
            height: 24,
          },
        ],
      },
    ],
  };
}
test("reusable UML renderer supports another domain and safely renders plain labels", () => {
  const diagram = diagramFixture();
  assert.equal(validateDiagram(diagram).multiplicityLabels, 2);
  const svg = renderSVG(diagram);
  assert(svg.includes('data-node-id="B"'));
  assert(svg.includes("Item &lt;Draft&gt;"));
  assert(
    !svg.includes("«»"),
    "Plain UML classes should not get an empty stereotype",
  );
  assert.equal((svg.match(/class="multiplicity"/g) || []).length, 2);
});
test("endpoint validation rejects switched multiplicities and wrong physical attachment", () => {
  const diagram = diagramFixture();
  diagram.edges[0].labels[0].nodeId = "B";
  assert.throws(() => validateDiagram(diagram), /wrong endpoint/);
  diagram.edges[0].labels[0].nodeId = "A";
  diagram.edges[0].paths = ["M300 50 L110 50"];
  assert.throws(() => validateDiagram(diagram), /starts at wrong entity/);
});
test("same-named entities have unique SVG identities, and abstract classes use UML italics", () => {
  const diagram = diagramFixture();
  for (const node of diagram.nodes) {
    node.name = "Shared name";
    node.isAbstract = true;
  }
  diagram.edges[0].sourceAggregation = "COMPOSITE";
  const svg = renderSVG(diagram);
  assert(svg.includes('id="node-A"') && svg.includes('id="node-B"'));
  assert.equal(
    (svg.match(/<text class="node-name"[^>]*font-style="italic"/g) || [])
      .length,
    2,
  );
  assert.match(svg, /marker-start="url\(#[^"]+-COMPOSITE\)"/);
});
test("a box says its kind by its header's colour and label, its body stays neutral", () => {
  const diagram = diagramFixture();
  diagram.nodes[0].stereotype = "type alias";
  diagram.nodes[1].stereotype = "interface";
  const svg = renderSVG(diagram);
  assert(svg.includes("«interface»") && !svg.includes("«type alias»"));
  assert.match(svg, /class="node-header"[^>]*fill="var\(--kind-interface,/);
  assert.match(svg, /class="node-header"[^>]*fill="var\(--kind-class,/);
  assert.equal(
    svg.match(/class="node-box"[^>]*fill="var\(--surface,/g).length,
    diagram.nodes.length,
  );
});
test("a box folds the rows it has no room for behind a link that expands it to show every one", () => {
  const { UMLNode } = loadComponents();
  const node = {
    ...{ id: "Big", name: "Big", stereotype: "class", foldMethods: true },
    ...{ x: 0, y: 0, width: 220, height: 300 },
    attributes: Array.from({ length: 20 }, (_, i) => ({
      id: `Big.field${i}`,
      name: `field${i}`,
      type: "String",
    })),
    methods: ["open(): void", "close(): void", "size(): int"].map((type) => ({
      id: `Big.${type}`,
      name: type,
      type,
    })),
  };
  const svg = (expanded) =>
    renderToStaticMarkup(
      createElement("svg", null, createElement(UMLNode, { node, expanded })),
    );
  const folded = svg(false);
  assert.match(folded, /data-expand=""[^>]*>5 more members</);
  assert.match(folded, /data-expand=""[^>]*>3 methods</);
  assert(!folded.includes(">field19<"));
  // A row a line meets stays in view.
  node.linked = ["Big.field19"];
  assert(svg(false).includes(">field19<"));
  delete node.linked;
  const whole = svg(true);
  for (let i = 0; i < 20; i++) assert(whole.includes(`>field${i}<`));
  assert(whole.includes(">size(): int<") && !whole.includes("data-expand"));
  // It grows down past the height it was laid out at.
  assert(Number(whole.match(/class="node-box"[^>]*height="(\d+)"/)[1]) > 300);
});
test("a route that crosses another jumps it, and one that only meets it does not", async () => {
  const { drawnRoutes } = await import("../src/canvas/jumps.mjs");
  const route = (id, d) => ({ id, paths: [d] });
  const scene = {
    edges: [
      route("level", "M0 100 L200 100"),
      route("upright", "M100 0 L100 200"),
      // Ends on the level line: a join, not a crossing.
      route("meets", "M150 0 L150 100"),
    ],
  };
  const jumps = drawnRoutes(scene);
  assert.deepEqual([...jumps.keys()], ["edge:level"]);
  assert.match(jumps.get("edge:level")[0], /L95 100 A5 5 0 0 0 105 100/);
  assert(!jumps.get("edge:level")[0].includes("145 100 A"));
});

test("a line's label grows zoomed out only into the room round it, away from what is near", async () => {
  const { labelRooms, LABEL_BOOST } =
    await import("../src/canvas/labelRoom.mjs");
  const name = (id, x, y) => ({
    id,
    kind: "name",
    x,
    y,
    width: 60,
    height: 20,
  });
  const line = (id, d, label) => ({
    id,
    paths: [d],
    labels: label ? [label] : [],
  });
  const scene = {
    nodes: [{ id: "box", x: 200, y: 60, width: 100, height: 80 }],
    edges: [
      line("free", "M-600 0 L-400 0", name("free", -530, -10)),
      // On the box's top edge: it stays as it is.
      line("touching", "M140 0 L140 40", name("touching", 139, 40)),
      // 5 short of the box: it grows away from it, over a line that only
      // crosses it.
      line("beside", "M100 100 L130 100", name("beside", 135, 90)),
      line("across", "M165 70 L165 300"),
    ],
  };
  const rooms = labelRooms(scene);
  assert.deepEqual(rooms.get("free"), {
    scale: LABEL_BOOST,
    origin: "50% 50%",
  });
  assert.equal(rooms.get("touching").scale, 1);
  assert.deepEqual(rooms.get("beside"), {
    scale: LABEL_BOOST,
    origin: "100% 50%",
  });
});
