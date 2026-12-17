// Comparisons too large to lay out in a moment.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const coord = require("../lib/index.cjs");

test("A key many tables refer to is routed in every view, without the router failing", async () => {
  // libavoid's pins that take several lines once corrupted its memory here.
  const fs = require("node:fs");
  const path = require("node:path");
  const folder = path.join(__dirname, "fixtures", "busy-key");
  // A router that fails still leaves every line a fallback path: its
  // warning tells.
  const warnings = [];
  const { warn } = console;
  console.warn = (...args) => warnings.push(args.join(" "));
  let prepared;
  try {
    ({ prepared } = await coord.prepareDiagrams({
      files: ["before.puml", "after.puml"].map((name) => ({
        path: name,
        text: fs.readFileSync(path.join(folder, name), "utf8"),
      })),
    }));
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(
    warnings.filter((w) => w.includes("router failed")),
    [],
  );
  const { payload } = prepared.get("after.puml");
  for (const views of [
    payload.views,
    payload.comparison.changeView.views,
    payload.comparison.baseline.views,
  ])
    assert(views[0].diagram.edges.every((e) => e.paths?.length));
});
