// A model without views shows every class but its datatypes and enumerations.
const defaultNodeIds = (model) =>
  model.classes
    .filter((c) => !["datatype", "enumeration"].includes(c.stereotype))
    .map((c) => c.id);
// The columns a view's elements are laid out in when it names none: each
// relation runs the way it reads, from a table to the table its key refers
// to, from a part's whole to the part, from a superclass to its subclasses,
// and an element stands one column past the furthest element that leads to
// it. A relation that would close a cycle runs back. Elements joined only
// within a column are never in one column together with their neighbour:
// each relation crosses at least one column.
function naturalColumns(names, edges, generalizations) {
  const order = new Map(names.map((id, i) => [id, i]));
  const out = new Map(names.map((id) => [id, []]));
  const directed = [
    ...edges.map((e) =>
      e.sourceAggregation === "COMPOSITE" || e.sourceAggregation === "SHARED"
        ? [e.sourceId, e.targetId]
        : e.targetAggregation === "COMPOSITE" ||
            e.targetAggregation === "SHARED"
          ? [e.targetId, e.sourceId]
          : [e.sourceId, e.targetId],
    ),
    // A subtype stands in the column past its supertype, so that a
    // hierarchy's lines are short, whatever else leads to the supertype.
    ...generalizations.map((g) => [g.generalId, g.specificId]),
  ].filter(([a, b]) => a !== b);
  for (const [a, b] of directed) out.get(a).push(b);
  // Depth-first, in the view's order, to find the relations that close a
  // cycle; the rest form an acyclic graph.
  const state = new Map();
  const back = new Set();
  const visit = (id) => {
    state.set(id, 1);
    for (const next of out.get(id)) {
      const s = state.get(next);
      if (s === 1) back.add(`${id}\u0000${next}`);
      else if (!s) visit(next);
    }
    state.set(id, 2);
  };
  for (const id of names) if (!state.has(id)) visit(id);
  const forward = directed.filter(([a, b]) => !back.has(`${a}\u0000${b}`));
  const rank = new Map(names.map((id) => [id, 0]));
  // Longest path: relax in topological order.
  const indegree = new Map(names.map((id) => [id, 0]));
  for (const [, b] of forward) indegree.set(b, indegree.get(b) + 1);
  const queue = names.filter((id) => !indegree.get(id));
  const succ = new Map(names.map((id) => [id, []]));
  for (const [a, b] of forward) succ.get(a).push(b);
  while (queue.length) {
    const id = queue.shift();
    for (const next of succ.get(id)) {
      rank.set(next, Math.max(rank.get(next), rank.get(id) + 1));
      indegree.set(next, indegree.get(next) - 1);
      if (!indegree.get(next)) queue.push(next);
    }
  }
  // A relation that runs back must still cross a column.
  for (let changed = true, pass = 0; changed && pass < names.length; pass++) {
    changed = false;
    for (const [a, b] of directed)
      if (rank.get(a) === rank.get(b)) {
        rank.set(b, rank.get(b) + 1);
        changed = true;
      }
  }
  const levels = [...new Set(rank.values())].sort((a, b) => a - b);
  return levels.map((level) =>
    names
      .filter((id) => rank.get(id) === level)
      .sort((a, b) => order.get(a) - order.get(b)),
  );
}
// Views contain presentation preferences only. Model IDs, never display names,
// identify their members, so two projects may each contain a class called User.
function prepareViews(model, settings) {
  if (!model.classes.length && !settings?.length) return [];
  const byId = new Map(model.classes.map((c) => [c.id, c]));
  const input = settings?.length
    ? settings
    : [
        {
          key: "model",
          label: "Model",
          title: model.title,
          nodeIds: defaultNodeIds(model),
        },
      ];
  if (new Set(input.map((v) => v.key)).size !== input.length)
    throw new Error("View keys must be unique");
  return input.map((view) => {
    if (
      view.mergeGeneralizations !== undefined &&
      typeof view.mergeGeneralizations !== "boolean"
    )
      throw new Error(`View ${view.key} mergeGeneralizations must be boolean`);
    if (
      view.direction !== undefined &&
      !["RIGHT", "DOWN"].includes(view.direction)
    )
      throw new Error(`View ${view.key} direction must be RIGHT or DOWN`);
    if (!/^[\w-]+$/.test(view.key))
      throw new Error(`Invalid view key: ${view.key}`);
    const names = view.nodeIds || [];
    if (
      !names.length ||
      new Set(names).size !== names.length ||
      names.some((id) => !byId.has(id))
    )
      throw new Error(`View ${view.key} needs unique, existing class IDs`);
    const visible = new Set(names);
    const edges = model.relations.filter(
      (r) =>
        visible.has(r.sourceId) &&
        visible.has(r.targetId) &&
        (!view.edgeIds || view.edgeIds.includes(r.id)),
    );
    const generalizations = model.generalizations.filter(
      (g) =>
        visible.has(g.specificId) &&
        visible.has(g.generalId) &&
        (!view.edgeIds || view.edgeIds.includes(g.id)),
    );
    if (
      view.edgeIds?.some(
        (id) => ![...edges, ...generalizations].some((e) => e.id === id),
      )
    )
      throw new Error(
        `View ${view.key} contains missing edges or hidden endpoints`,
      );
    let columns = view.columns;
    if (!columns) columns = naturalColumns(names, edges, generalizations);
    const ordered = columns.flat();
    if (
      ordered.length !== names.length ||
      new Set(ordered).size !== names.length ||
      ordered.some((id) => !visible.has(id))
    )
      throw new Error(
        `View ${view.key} columns must contain each visible ID exactly once`,
      );
    const focusNames = view.focusIds || names.slice(0, 3);
    if (focusNames.some((id) => !visible.has(id)))
      throw new Error(`View ${view.key} focus refers to a hidden node`);
    return {
      key: view.key,
      label: view.label || view.key,
      title: view.title || model.title,
      names,
      nodeIds: names,
      columns,
      focusNames,
      edges,
      generalizations,
      generalizationSets: model.partitions || [],
      mergeGeneralizations: view.mergeGeneralizations !== false,
      direction: view.direction || "AUTO",
    };
  });
}
module.exports = { prepareViews, defaultNodeIds, naturalColumns };
