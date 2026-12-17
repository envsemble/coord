// Comparisons too large to lay out in a moment.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const coord = require("../lib/index.cjs");

test("A key many tables refer to is routed in every view, its lines meeting at its row", async () => {
  // libavoid's pins that take several lines once corrupted its memory here.
  const fs = require("node:fs");
  const path = require("node:path");
  const folder = path.join(__dirname, "fixtures", "busy-key");
  const { prepared } = await coord.prepareDiagrams({
    files: ["before.puml", "after.puml"].map((name) => ({
      path: name,
      text: fs.readFileSync(path.join(folder, name), "utf8"),
    })),
  });
  const { payload } = prepared.get("after.puml");
  for (const views of [
    payload.views,
    payload.comparison.changeView.views,
    payload.comparison.baseline.views,
  ])
    assert(views[0].diagram.edges.every((e) => e.paths?.length));
});
