// A view's packages folded: each package one box that lists its elements,
// the relations between two packages one line that counts them, and the
// elements outside every package as they are. It is the overview a reader
// opens a large grouped diagram on, laid out as a flat view of its own.
const { naturalColumns } = require("./prepareViews.cjs");

const foldedId = (name) => `package:${name}`;

/**
 * The folded view and the classes, relations and generalizations it is laid
 * out from, or null when fewer than two packages would fold.
 */
function foldPackages(view, classes, relations, generalizations, clusters) {
  const packages = clusters.filter((c) => c.name);
  if (packages.length < 2) return null;
  const owner = new Map();
  for (const p of packages)
    for (const id of p.members) owner.set(id, foldedId(p.name));
  const endOf = (id) => owner.get(id) || id;
  const folded = new Map();
  for (const p of packages)
    folded.set(foldedId(p.name), {
      id: foldedId(p.name),
      name: p.name,
      stereotype: "package",
      members: p.members,
      attributes: p.members.map((id) => ({
        id: `${foldedId(p.name)}:${id}`,
        name: classes.get(id).name,
        type: "",
      })),
      methods: [],
    });
  const names = [
    ...packages.map((p) => foldedId(p.name)),
    ...view.names.filter((id) => !owner.has(id)),
  ];
  const all = new Map([...classes, ...folded]);
  // The relations and generalizations between loose elements stay; the rest
  // that cross a package's border join one line per pair of ends.
  const loose = (a, b) => !owner.has(a) && !owner.has(b);
  const kept = relations.filter((r) => loose(r.sourceId, r.targetId));
  const keptGeneralizations = generalizations.filter((g) =>
    loose(g.specificId, g.generalId),
  );
  const pairs = new Map();
  const join = (a, b, name, relation) => {
    const [x, y] = [endOf(a), endOf(b)];
    if (x === y || loose(a, b)) return;
    const key = x < y ? `${x}\u0000${y}` : `${y}\u0000${x}`;
    const pair = pairs.get(key) || {
      source: x,
      target: y,
      names: [],
      relations: [],
      forward: [],
    };
    pair.names.push(name);
    pair.relations.push(relation);
    pair.forward.push(x === pair.source);
    pairs.set(key, pair);
  };
  for (const r of relations) join(r.sourceId, r.targetId, r.name || "", r);
  for (const g of generalizations)
    join(g.specificId, g.generalId, "is a", { generalization: g });
  // A line that stands for one relation is drawn as that relation is: its
  // direction, its ends; one for several, plainly.
  const kindOf = (r) =>
    r && !r.generalization
      ? {
          type: r.type || "association",
          stereotype: r.stereotype || "",
          ...(r.navigable ? { navigable: true } : {}),
          ...(r.realization ? { realization: true } : {}),
          sourceAggregation: r.sourceAggregation,
          targetAggregation: r.targetAggregation,
          sourceMultiplicity: r.sourceMultiplicity || "",
          targetMultiplicity: r.targetMultiplicity || "",
        }
      : { type: "association", stereotype: "" };
  const lines = [],
    foldedGeneralizations = [];
  [...pairs.values()].forEach((p, i) => {
    const one = p.relations.length === 1 ? p.relations[0] : null;
    // Generalizations alone, all one way: the package of the specifics is
    // a kind of the other's, drawn so.
    const kinds =
      p.relations.every((r) => r?.generalization) && p.forward.every(Boolean);
    // Dependencies alone, as several: one dependency, so a diagram whose
    // lines all are draws them alike.
    const uses = p.relations.every(
      (r) => r && !r.generalization && r.stereotype === "dependency",
    );
    if (kinds)
      foldedGeneralizations.push({
        id: `folded-${i}`,
        specificId: p.source,
        generalId: p.target,
        ...(p.relations.every((r) => r.generalization.realization)
          ? { realization: true }
          : {}),
        folded: p.relations.length,
      });
    else
      lines.push({
        id: `folded-${i}`,
        sourceId: p.source,
        targetId: p.target,
        ...(one || !uses
          ? kindOf(one)
          : { type: "association", stereotype: "dependency" }),
        name: p.names.length === 1 ? p.names[0] : `${p.names.length} relations`,
        folded: p.names.length,
      });
  });
  const edges = [...kept, ...lines];
  const allGeneralizations = [...keptGeneralizations, ...foldedGeneralizations];
  return {
    view: {
      ...view,
      names,
      nodeIds: names,
      columns: naturalColumns(names, edges, allGeneralizations),
      focusNames: names.slice(0, 3),
      captured: false,
      captions: undefined,
      compact: false,
      room: undefined,
      across: undefined,
    },
    classes: all,
    relations: edges,
    generalizations: allGeneralizations,
  };
}

module.exports = { foldPackages, foldedId };
