// Comparing a proposal with its baseline: what changed by identity, leaving
// out presentation, drawn on the layout both share.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const coord = require("../lib/index.cjs");
const { validateDiagram } = require("../lib/layout/validateDiagram.cjs");

const ENROLLMENT = `class Student {
  name : string
}
class Enrollment
Student "1" -- "0..*" Enrollment : enrolled`;
// A class diagram and a proposal of it: the proposal's prepared viewer.
async function proposal(base, proposed) {
  const { prepared } = await coord.prepareDiagrams({
    files: [
      { path: "base.puml", text: `@startuml\n${base}\n@enduml\n` },
      {
        path: "proposal.puml",
        text: `@startuml\n' coord proposal base.puml\n${proposed}\n@enduml\n`,
      },
    ],
  });
  return prepared.get("proposal.puml");
}

test("Comparison finds changed types and counts by identity, and nothing in a reordered diagram", async () => {
  const { payload } = await proposal(
    ENROLLMENT,
    ENROLLMENT.replace("name : string", "name : number").replace(
      '"0..*" Enrollment',
      '"1..*" Enrollment',
    ),
  );
  const { changes } = payload.comparison.changes;
  assert.deepEqual(
    changes
      .filter((c) => c.elementId)
      .map((c) => [c.elementId, c.properties.map((p) => p.key)]),
    [
      ["Student.name", ["type"]],
      ["relation:Student:Enrollment:enrolled", ["targetMultiplicity"]],
    ],
  );
  assert(
    !changes
      .flatMap((c) => c.properties)
      .some((p) => ["x", "location", "evidence", "line"].includes(p.key)),
  );
  const reordered = `class Enrollment
' coord evidence {"file":"moved.ts","line":99}
class Student {
  name : string
}
Student "1" -- "0..*" Enrollment : enrolled`;
  assert.equal(
    (await proposal(ENROLLMENT, reordered)).payload.comparison.changes.changes
      .length,
    0,
  );
});

test("Comparison shares orthogonal geometry and retains removed elements and routes", async () => {
  const { payload: p } = await proposal(
    ENROLLMENT,
    `class Student {
  name : string
}
class Course
Student "1" -- "0..*" Course : attends`,
  );
  const a = p.comparison.baseline.views[0].diagram,
    b = p.views[0].diagram,
    c = p.comparison.changeView.views[0].diagram;
  for (const node of a.nodes.filter((n) =>
    b.nodes.some((m) => m.id === n.id),
  )) {
    const same = b.nodes.find((n) => n.id === node.id);
    assert.deepEqual(
      [node.x, node.y, node.width, node.height],
      [same.x, same.y, same.width, same.height],
    );
  }
  assert.equal(
    c.nodes.find((n) => n.id === "Enrollment").changeStatus,
    "removed",
  );
  assert.equal(c.nodes.find((n) => n.id === "Course").changeStatus, "added");
  assert(
    c.edges.some(
      (e) =>
        e.id === "relation:Student:Enrollment:enrolled" &&
        e.changeStatus === "removed",
    ),
  );
  assert(
    c.edges.some(
      (e) =>
        e.id === "relation:Student:Course:attends" &&
        e.changeStatus === "added",
    ),
  );
  // With no views of their own, the members show one view of everything.
  assert.deepEqual(
    p.comparison.changeView.views.map((v) => v.key),
    ["comparison"],
  );
  for (const scene of [a, b, c]) validateDiagram(scene);
});

test("A relation moved to other ends keeps its old route, removed, beside its new one", async () => {
  const base = `${ENROLLMENT}
class Course
Student --|> Enrollment`;
  const { payload } = await proposal(
    base,
    base
      .replace('"0..*" Enrollment : enrolled', '"0..*" Course : enrolled')
      .replace("Student --|> Enrollment", "Student --|> Course"),
  );
  const scene = payload.comparison.changeView.views[0].diagram;
  assert.deepEqual(
    scene.edges.map((e) => [e.id, e.target, e.changeStatus]).sort(),
    [
      ["generalization:Student:Course", "Course", "added"],
      ["generalization:Student:Enrollment", "Enrollment", "removed"],
      ["relation:Student:Course:enrolled", "Course", "added"],
      ["relation:Student:Enrollment:enrolled", "Enrollment", "removed"],
    ],
  );
  // Each is drawn on a route of its own.
  const routes = scene.edges.map((e) => e.paths.join());
  assert(routes.every(Boolean));
  assert.equal(new Set(routes).size, routes.length);
  validateDiagram(scene);
});

test("An association that becomes inheritance draws both routes", async () => {
  const { payload } = await proposal(
    ENROLLMENT,
    ENROLLMENT.replace(
      'Student "1" -- "0..*" Enrollment : enrolled',
      "Student --|> Enrollment",
    ),
  );
  const scene = payload.comparison.changeView.views[0].diagram;
  assert.deepEqual(
    scene.edges.map((e) => [e.id, e.type, e.changeStatus]).sort(),
    [
      ["generalization:Student:Enrollment", "generalization", "added"],
      ["relation:Student:Enrollment:enrolled", "association", "removed"],
    ],
  );
  validateDiagram(scene);
});

test("Only an abstract base type most of a capture extends goes without lines, decided in a change view as in the version it shows", async () => {
  // Base has seven subtypes before and five after: drawn without its lines
  // only in the baseline. Hub, referred to by seven, keeps its lines.
  const capture = (types, compares) => {
    const { diagram } = coord.parseDiagram(
      `@startuml\nabstract class Base\nclass Hub\n${types.map((t) => `class ${t}`).join("\n")}\n${types
        .filter((t) => /^[AR]\d/.test(t))
        .map((t) => `Base <|-- ${t}\n${t} --> Hub`)
        .join("\n")}\n@enduml\n`,
    );
    diagram.capture = {
      capturedAt: "2026-10-01T10:00:00.000Z",
      adapter: { id: "coord-typescript", version: "1.0.0" },
      source: { kind: "typescript", identity: "shop", scope: ["src"] },
      coverage: { status: "complete", diagnostics: [] },
      limitations: [],
    };
    diagram.compares = compares;
    return coord.formatDiagram(diagram);
  };
  const kept = ["A1", "A2", "A3", "A4", "A5", "F1", "F2", "F3", "F4"];
  const { prepared } = await coord.prepareDiagrams({
    files: [
      { path: "before.puml", text: capture([...kept, "R1", "R2"], null) },
      {
        path: "after.puml",
        text: capture([...kept, "N1", "N2"], "before.puml"),
      },
    ],
  });
  const { payload } = prepared.get("after.puml");
  const diagramOf = (views) => views[0].diagram;
  const base = (views) =>
    diagramOf(views).nodes.find((n) => n.name === "Base").subtypes;
  const into = (views, name) =>
    diagramOf(views).edges.filter((e) => [e.source, e.target].includes(name))
      .length;
  assert.equal(base(payload.comparison.baseline.views), 7);
  assert.equal(into(payload.comparison.baseline.views, "Hub"), 7);
  assert.equal(base(payload.views), undefined);
  assert.equal(base(payload.comparison.changeView.views), undefined);
  assert.equal(into(payload.comparison.changeView.views, "Hub"), 7);
});

test("A key's line meets its column in the change view when columns are added above it", async () => {
  const tables = (columns) =>
    `entity U {\n  *id : uuid <<PK>>\n}\nentity T {\n  *id : uuid <<PK>>\n  --\n${columns}  u_id : uuid <<FK>>\n}\nU ||--o{ T : u_id`;
  const { payload } = await proposal(
    tables("  a : text\n"),
    tables("  new1 : text\n  new2 : text\n  a : text\n"),
  );
  const { rowOffset } = await import("../src/canvas/anatomy.mjs");
  for (const views of [payload.views, payload.comparison.changeView.views]) {
    const d = views[0].diagram;
    const t = d.nodes.find((n) => n.id === "T");
    const edge = d.edges.find((e) => e.sourceMember === "T.u_id");
    const ys = edge.paths
      .join(" ")
      .match(/-?\d+(\.\d+)?/g)
      .map(Number)
      .filter((_, i) => i % 2);
    assert(ys.some((y) => Math.abs(y - (t.y + rowOffset(t, "T.u_id"))) < 6));
  }
});
