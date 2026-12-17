const ELK = require("elkjs");
const { fitScale } = require("./fitScale.cjs");
const elk = new ELK();
const { readability } = require("./readability.cjs");
const {
  generalizationGroups,
  groupLabel,
} = require("./generalizationGroups.cjs");
const { knownMultiplicity } = require("./multiplicity.cjs");
const { layoutGroups } = require("./groups.cjs");
const { layoutGrouped } = require("./layoutGrouped.cjs");
const { foldPackages } = require("./foldPackages.cjs");
const {
  nodeAnatomy,
  relationRows,
  rowOffset,
} = require("../../src/canvas/anatomy.mjs");
const { loadRouter, routerReady } = require("../../src/canvas/router.mjs");
const round = (n) => Number(n.toFixed(2));
/** The room each relation's end takes along a box's side. */
const PORT_SPACING = 28;
// Names that only repeat what a relation is: every captured type-use
// dependency has the first, and some relations are named only the second.
// Repeated on each edge they say nothing the line does not.
const GENERIC_NAMES = new Set(["declared type use", "association"]);
/**
 * The relation's name label, or null when it would carry no information. A
 * stereotype is not drawn: the line's style shows a dependency, and diagrams
 * stay plain.
 */
function relationLabel(relation) {
  const name =
    typeof relation.name === "string" &&
    !GENERIC_NAMES.has(relation.name.trim().toLowerCase())
      ? relation.name.trim()
      : "";
  return name || null;
}
/** The box a label's text needs: a count at a relation's end, or a name. */
function labelSize(text, end) {
  const lines = text.split("\n");
  return {
    width: Math.max(
      end ? 26 : 0,
      Math.max(...lines.map((t) => t.length)) * (end ? 7.5 : 7) + 14,
    ),
    height: end ? 24 : lines.length * 17 + 8,
  };
}
function label(id, text, placement = "CENTER") {
  return {
    id,
    text,
    ...labelSize(text, placement !== "CENTER"),
    layoutOptions: { "elk.edgeLabels.placement": placement },
  };
}
function points(edge) {
  return edge.sections.flatMap((s) => [
    s.startPoint,
    ...(s.bendPoints || []),
    s.endPoint,
  ]);
}
function overlapping(a, b, pad = 0) {
  return (
    a.x < b.x + b.width - pad &&
    a.x + a.width > b.x + pad &&
    a.y < b.y + b.height - pad &&
    a.y + a.height > b.y + pad
  );
}
function placeEndLabels(graph) {
  const occupied = [
    ...graph.children,
    ...graph.edges.flatMap((e) =>
      (e.labels || []).filter((l) => l.id.endsWith("-name")),
    ),
  ];
  for (const e of graph.edges)
    for (const l of (e.labels || []).filter((l) => !l.id.endsWith("-name"))) {
      let p = points(e);
      if (l.layoutOptions["elk.edgeLabels.placement"] === "HEAD")
        p = p.slice().reverse();
      const endpoint = p[0];
      const candidates = [
        {
          x: l.x,
          y: l.y,
          score:
            Math.abs(l.x + l.width / 2 - endpoint.x) +
            Math.abs(l.y + l.height / 2 - endpoint.y) +
            20,
        },
      ];
      // Self-loops have very short terminal segments. Offer placements beside
      // each actual endpoint so a count cannot migrate to the opposite side.
      for (const x of [endpoint.x + 4, endpoint.x - l.width - 4])
        for (const y of [endpoint.y + 4, endpoint.y - l.height - 4])
          candidates.push({ x, y, score: l.width / 2 + l.height / 2 + 24 });
      let traveled = 0;
      for (let i = 1; i < p.length && traveled < 260; i++) {
        const a = p[i - 1],
          b = p[i],
          dx = Math.sign(b.x - a.x),
          dy = Math.sign(b.y - a.y),
          length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
        for (let d = 10; d < Math.min(length, 260 - traveled); d += 8) {
          const x = a.x + dx * d,
            y = a.y + dy * d;
          if (dx) {
            const left = dx > 0 ? x : x - l.width;
            candidates.push(
              { x: left, y: y - l.height - 3, score: traveled + d + 4 },
              { x: left, y: y + 3, score: traveled + d + 6 },
            );
          } else
            candidates.push(
              { x: x + 4, y: y - l.height / 2, score: traveled + d + 12 },
              {
                x: x - l.width - 4,
                y: y - l.height / 2,
                score: traveled + d + 14,
              },
            );
        }
        traveled += length;
      }
      const chosen = candidates
        .sort((a, b) => a.score - b.score)
        .find(
          (c) =>
            c.x >= 0 &&
            c.y >= 0 &&
            Math.abs(c.x + l.width / 2 - endpoint.x) +
              Math.abs(c.y + l.height / 2 - endpoint.y) <=
              80 &&
            !occupied.some((o) => overlapping({ ...l, ...c }, o, -2)),
        );
      // Where every place near its end is taken, the count takes the
      // nearest one anyway: overlapping a little is better than no diagram.
      const placed =
        chosen || candidates.find((c) => c.x >= 0 && c.y >= 0) || candidates[0];
      Object.assign(l, { x: placed.x, y: placed.y });
      occupied.push(l);
    }
}
function geometry(graph) {
  const byId = new Map(graph.children.map((n) => [n.id, n]));
  let segments = 0;
  for (const edge of graph.edges) {
    if (!edge.sections?.length) throw Error("Missing edge route: " + edge.id);
    for (const section of edge.sections) {
      const p = [
        section.startPoint,
        ...(section.bendPoints || []),
        section.endPoint,
      ];
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1],
          b = p[i];
        segments++;
        if (Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01)
          throw Error("Diagonal edge: " + edge.id);
        for (const n of graph.children) {
          if (n.id === edge.sources[0] || n.id === edge.targets[0]) continue;
          const inset = 1;
          if (
            Math.abs(a.x - b.x) < 0.01 &&
            a.x > n.x + inset &&
            a.x < n.x + n.width - inset &&
            Math.max(a.y, b.y) > n.y + inset &&
            Math.min(a.y, b.y) < n.y + n.height - inset
          )
            throw Error("Edge crosses node: " + edge.id + " / " + n.id);
          if (
            Math.abs(a.y - b.y) < 0.01 &&
            a.y > n.y + inset &&
            a.y < n.y + n.height - inset &&
            Math.max(a.x, b.x) > n.x + inset &&
            Math.min(a.x, b.x) < n.x + n.width - inset
          )
            throw Error("Edge crosses node: " + edge.id + " / " + n.id);
        }
      }
    }
    for (const l of edge.labels || [])
      for (const n of byId.values())
        if (overlapping(l, n, 1))
          throw Error("Label overlaps node: " + edge.id + " / " + n.id);
  }
  for (let i = 0; i < graph.children.length; i++)
    for (let j = i + 1; j < graph.children.length; j++)
      if (overlapping(graph.children[i], graph.children[j], 1))
        throw Error("Nodes overlap");
  const labels = graph.edges.flatMap((e) => e.labels || []);
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++)
      if (overlapping(labels[i], labels[j], 1))
        throw Error("Relation labels overlap");
  return {
    nodes: graph.children.length,
    edges: graph.edges.length,
    orthogonalSegments: segments,
    width: round(graph.width),
    height: round(graph.height),
  };
}
function alignInheritanceBars(graph, groups, routedEdges, direction) {
  const routes = new Map(graph.edges.map((e) => [e.id, e]));
  const data = new Map(routedEdges.map((e) => [e.id, e]));
  const originals = new Map();
  const axis = direction === "DOWN" ? "y" : "x";
  for (const group of groups) {
    const branches = group.branchIds.map((id) => {
      const edge = routes.get(id);
      const p = points(edge);
      if (data.get(id).reversed) p.reverse();
      return { edge, source: p[0], junction: p.at(-1) };
    });
    // Siblings on one row/column can use a single straight crossbar. Keep ELK's
    // attachment ports and its routes for mixed levels or crowded diagrams.
    if (
      !branches.every(
        (b) => Math.abs(b.source[axis] - branches[0].source[axis]) < 0.02,
      )
    )
      continue;
    for (const { edge, source, junction } of branches) {
      originals.set(edge.id, edge.sections);
      let p = [
        source,
        direction === "DOWN"
          ? { x: source.x, y: junction.y }
          : { x: junction.x, y: source.y },
        junction,
      ];
      p = p.filter(
        (point, i) => !i || point.x !== p[i - 1].x || point.y !== p[i - 1].y,
      );
      if (data.get(edge.id).reversed) p.reverse();
      edge.sections = [
        { startPoint: p[0], bendPoints: p.slice(1, -1), endPoint: p.at(-1) },
      ];
    }
  }
  try {
    geometry(graph);
  } catch {
    for (const [id, sections] of originals) routes.get(id).sections = sections;
  }
}
// What a box shows above its name besides its kind (see captionOf in
// anatomy.mjs), as the view decided it.
function captions(view, id) {
  return {
    ...(view.captions?.has(id) ? { packageName: view.captions.get(id) } : {}),
    ...(view.supertypes?.has(id) ? { extends: view.supertypes.get(id) } : {}),
    ...(view.subtypes?.has(id) ? { subtypes: view.subtypes.get(id) } : {}),
    ...(view.referencedBy?.has(id)
      ? { referencedBy: view.referencedBy.get(id) }
      : {}),
    ...(view.references?.has(id)
      ? { references: view.references.get(id) }
      : {}),
    ...(view.linked?.has(id) ? { linked: [...view.linked.get(id)] } : {}),
  };
}
const captioned = (view, c) => ({ ...c, ...captions(view, c.id) });
// A view's boxes but those a change removes: a change view laid out on the
// shared layout of every version decides by what the version it shows has.
const shownNames = (view, classes) =>
  view.names.filter((id) => classes.get(id)?.changeStatus !== "removed");
/**
 * A captured model's base types that most of it extends (an entity base
 * class every entity inherits): drawn as trees, their lines would run across
 * the whole diagram. Each subtype names the base type it extends instead,
 * and the base type how many do. A model someone wrote keeps every line.
 * A change view counts what the version it shows has, not what it removes,
 * so it decides as that version does.
 */
const BASE_SUBTYPES = 6;
function baseTypes(view, classes, generalizations) {
  if (!view.captured || shownNames(view, classes).length < 12)
    return { view, generalizations };
  const count = new Map();
  for (const g of generalizations)
    if (g.changeStatus !== "removed")
      count.set(g.generalId, (count.get(g.generalId) || 0) + 1);
  const bases = new Set(
    [...count].filter(([, n]) => n >= BASE_SUBTYPES).map(([id]) => id),
  );
  if (!bases.size) return { view, generalizations };
  const supertypes = new Map();
  for (const g of generalizations)
    if (bases.has(g.generalId))
      supertypes.set(g.specificId, [
        ...(supertypes.get(g.specificId) || []),
        classes.get(g.generalId).name,
      ]);
  return {
    view: {
      ...view,
      supertypes,
      subtypes: new Map([...bases].map((id) => [id, count.get(id)])),
    },
    generalizations: generalizations.filter((g) => !bases.has(g.generalId)),
  };
}
/**
 * A captured schema's tables that most others refer to (the tenant every
 * row belongs to): their keys' lines would run as one bundle across the
 * whole diagram. Each key names the table instead, in place of its type, and
 * the table says how many refer to it, as base types do (see baseTypes),
 * counting as they do only what the version shown has.
 */
const HUB_REFERENCES = 6;
function hubTables(view, classes, relations) {
  if (!view.captured || shownNames(view, classes).length < 12)
    return { view, relations };
  const from = new Map();
  for (const r of relations)
    if (
      r.stereotype === "foreign key" &&
      r.sourceId !== r.targetId &&
      r.changeStatus !== "removed"
    ) {
      if (!from.has(r.targetId)) from.set(r.targetId, new Set());
      from.get(r.targetId).add(r.sourceId);
    }
  const hubs = new Set(
    [...from].filter(([, s]) => s.size >= HUB_REFERENCES).map(([id]) => id),
  );
  if (!hubs.size) return { view, relations };
  const elided = (r) =>
    r.stereotype === "foreign key" &&
    hubs.has(r.targetId) &&
    !hubs.has(r.sourceId);
  const references = new Map();
  for (const r of relations.filter(elided)) {
    const source = classes.get(r.sourceId),
      target = classes.get(r.targetId);
    const row = relationRows(r, source, target).sourceMember;
    if (!row) continue;
    references.set(r.sourceId, {
      ...references.get(r.sourceId),
      [row]: target.name,
    });
  }
  return {
    view: {
      ...view,
      references,
      referencedBy: new Map([...hubs].map((id) => [id, from.get(id).size])),
    },
    relations: relations.filter((r) => !elided(r)),
  };
}
async function layoutFlat(view, classes, relations, generalizations) {
  if (!view.direction || view.direction === "AUTO")
    view = { ...view, direction: "RIGHT" };
  const allEdges = [
    ...generalizations.map((g) => ({
      ...g,
      id: g.id || `generalization-${g.specificId}-${g.generalId}`,
      sourceId: g.specificId,
      targetId: g.generalId,
      generalization: true,
    })),
    ...relations.map((r) => ({ ...r })),
  ];
  // Class-diagram relations have no process-flow ordering. Give the layered
  // router a balanced rank order, while preserving every UML end and arrow.
  const columns = view.columns;
  const rank = new Map(columns.flatMap((ns, i) => ns.map((n) => [n, i])));
  const groups = generalizationGroups(view, generalizations);
  const inheritanceOnly = groups.length > 0 && relations.length === 0;
  const bySemanticId = new Map(allEdges.map((e) => [e.id, e]));
  const routedEdges = [];
  const memberRoutes = new Map();
  for (const group of groups) {
    const parentRank = rank.get(group.target);
    const average =
      group.sourceIds.reduce((sum, id) => sum + rank.get(id), 0) /
      group.sourceIds.length;
    rank.set(
      group.junctionId,
      parentRank + (average < parentRank ? -0.5 : 0.5),
    );
    for (const [i, id] of group.memberIds.entries()) {
      const edge = bySemanticId.get(id);
      const route = {
        ...edge,
        id: group.branchIds[i],
        targetId: group.junctionId,
      };
      routedEdges.push(route);
      if (!memberRoutes.has(id)) memberRoutes.set(id, []);
      memberRoutes.get(id).push({ route, group });
    }
    routedEdges.push({
      id: group.trunkId,
      sourceId: group.junctionId,
      targetId: group.target,
      generalization: true,
      groupLabel: groupLabel(group),
    });
  }
  // Relations that join the same two rows are one line: the first is
  // routed, the rest follow it. Two keys can (a column's own key and a
  // tenant's composite one over it), and so can two classes that each hold
  // the other (a job its customer, the customer its jobs): their line runs
  // from row to row, an arrow at each end.
  const rowsOf = new Map(
    relations.map((e) => [
      e.id,
      relationRows(e, classes.get(e.sourceId), classes.get(e.targetId)),
    ]),
  );
  const twinOf = new Map(),
    joined = new Map(),
    held = new Map();
  for (const e of relations) {
    const rows = rowsOf.get(e.id);
    if (!rows.sourceMember || e.sourceId === e.targetId) continue;
    if (e.stereotype === "foreign key") {
      if (!rows.targetMember) continue;
      const key = `${rows.sourceMember}>${rows.targetMember}`;
      if (joined.has(key))
        twinOf.set(e.id, { id: joined.get(key), reversed: false });
      else joined.set(key, e.id);
      continue;
    }
    const kind = `${e.type || ""}:${e.stereotype || ""}`;
    const other = (held.get(`${e.targetId}>${e.sourceId}:${kind}`) || []).find(
      (f) => {
        const back = rowsOf.get(f.id);
        return (
          !twinOf.has(f.id) &&
          (!back.targetMember || back.targetMember === rows.sourceMember) &&
          (!rows.targetMember || rows.targetMember === back.sourceMember)
        );
      },
    );
    if (other && !edgeLabels(e).length) {
      rowsOf.set(other.id, {
        ...rowsOf.get(other.id),
        targetMember: rows.sourceMember,
      });
      twinOf.set(e.id, { id: other.id, reversed: true });
      continue;
    }
    const at = `${e.sourceId}>${e.targetId}:${kind}`;
    held.set(at, [...(held.get(at) || []), e]);
  }
  routedEdges.push(
    ...allEdges.filter((e) => !memberRoutes.has(e.id) && !twinOf.has(e.id)),
  );
  // The rows lines leave from and arrive at stay in a box past its row
  // limit (see nodeAnatomy), so no line meets a row it hides.
  const linked = new Map();
  const link = (id, member) => {
    if (!member) return;
    if (!linked.has(id)) linked.set(id, new Set());
    linked.get(id).add(member);
  };
  for (const e of relations) {
    const rows = rowsOf.get(e.id);
    link(e.sourceId, rows.sourceMember);
    link(e.targetId, rows.targetMember);
  }
  view = { ...view, linked };
  for (const e of routedEdges) {
    if (
      e.sourceId !== e.targetId &&
      rank.get(e.sourceId) === rank.get(e.targetId)
    )
      throw Error(
        "Adjacent nodes share a layout rank: " +
          e.sourceId +
          " / " +
          e.targetId,
      );
    e.reversed = rank.get(e.sourceId) > rank.get(e.targetId);
  }
  const portCounts = new Map(
    [...view.names, ...groups.map((g) => g.junctionId)].map((name) => [
      name,
      { left: 0, right: 0 },
    ]),
  );
  for (const edge of routedEdges) {
    portCounts.get(edge.sourceId)[edge.reversed ? "left" : "right"]++;
    portCounts.get(edge.targetId)[edge.reversed ? "right" : "left"]++;
  }
  // A relation that stands for a member (a foreign key's column, a field of
  // the other class's type) leaves its box at that row, on the side facing
  // the other box: left to right, ELK routes it from a port there.
  const boxes = new Map(
    view.names.map((name) => {
      const c = classes.get(name);
      const node = { ...captioned(view, c), foldMethods: view.foldMethods };
      return [
        name,
        { node, box: nodeAnatomy(node, { foldMethods: view.foldMethods }) },
      ];
    }),
  );
  const rowPorts = new Map(view.names.map((name) => [name, new Map()]));
  // Each relation leaves and arrives at a port of its own: lines into one
  // row (a key many tables refer to) fan out across it rather than meet.
  const portOf = (nodeId, memberId, side, edgeId) => {
    if (!memberId || !boxes.has(nodeId)) return null;
    const y = rowOffset(boxes.get(nodeId).node, memberId);
    if (y === null) return null;
    const key = `${side}:${memberId}:${edgeId}`;
    const own = rowPorts.get(nodeId);
    if (!own.has(key))
      own.set(key, {
        id: `${nodeId}|${key}`,
        side,
        y,
      });
    return own.get(key).id;
  };
  const ported = new Set();
  const across = !view.direction || view.direction === "RIGHT";
  const elkEnds = (e) => {
    const from = e.reversed ? e.targetId : e.sourceId,
      to = e.reversed ? e.sourceId : e.targetId;
    if (!across || e.generalization || e.sourceId === e.targetId)
      return { sources: [from], targets: [to] };
    const rows = rowsOf.get(e.id);
    const memberOf = (id) =>
      id === e.sourceId ? rows.sourceMember : rows.targetMember;
    const fromPort = portOf(from, memberOf(from), "EAST", e.id),
      toPort = portOf(to, memberOf(to), "WEST", e.id);
    if (fromPort || toPort) ported.add(e.id);
    return { sources: [fromPort || from], targets: [toPort || to] };
  };
  const ends = new Map(routedEdges.map((e) => [e.id, elkEnds(e)]));
  // A box whose rows hold ports takes every other end at a port too, beside
  // its name on the side facing the other box: ELK would put a free end of
  // such a box anywhere along it, and route round to get there.
  const free = new Map();
  for (const e of routedEdges)
    for (const [key, side] of [
      ["sources", "EAST"],
      ["targets", "WEST"],
    ]) {
      const id = ends.get(e.id)[key][0];
      if (!rowPorts.get(id)?.size || e.sourceId === e.targetId) continue;
      const at = `${id}:${side}`;
      if (!free.has(at)) free.set(at, []);
      free.get(at).push({ edge: e.id, key });
    }
  for (const [at, list] of free) {
    const [id, side] = at.split(":");
    const { box } = boxes.get(id);
    // A few beside the name, more spread down the side.
    const [top, bottom] =
      list.length <= 3 ? [8, box.header - 8] : [8, box.height - 8];
    list.forEach(({ edge, key }, i) => {
      const y =
        list.length === 1
          ? box.header / 2
          : top + ((bottom - top) * i) / (list.length - 1);
      const port = { id: `${id}|${side}:free:${edge}`, side, y };
      rowPorts.get(id).set(port.id, port);
      ends.get(edge)[key] = [port.id];
      ported.add(edge);
    });
  }
  // The ends on one side keep room between them, each as near its row as
  // the others allow: relations into one key spread along the box rather
  // than meet at it.
  const { spreadEnds } = require("../../src/canvas/arrange.mjs");
  for (const [name, own] of rowPorts) {
    const { box } = boxes.get(name);
    for (const side of ["EAST", "WEST"]) {
      const list = [...own.values()].filter((p) => p.side === side);
      const placed = spreadEnds(
        list.map((p) => p.y),
        8,
        box.height - 8,
      );
      list.forEach((p, i) => (p.y = placed[i]));
    }
  }
  // A ported end sits where its port is, so takes no room along the side:
  // ELK's source end is on its box's right, its target end on the left.
  for (const e of routedEdges) {
    const { sources, targets } = ends.get(e.id);
    const from = e.reversed ? e.targetId : e.sourceId,
      to = e.reversed ? e.sourceId : e.targetId;
    if (sources[0] !== from) portCounts.get(from).right--;
    if (targets[0] !== to) portCounts.get(to).left--;
  }
  // A group's elements that lines from outside it reach stand further
  // apart, for those lines to run between them (layoutGrouped.cjs): `room`
  // between its layers, `across` between elements side by side.
  const room = view.room || 0;
  const apart = view.across ?? room;
  const graph = {
    id: "diagram",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": view.direction || "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      // Parts no relation joins are packed in rows about twice as wide as
      // tall, as the window is, rather than stacked down one column.
      "elk.aspectRatio": "2",
      "elk.padding": "[top=28,left=28,bottom=28,right=28]",
      // Room between the boxes, so a relation runs straight into each end
      // and its arrowhead, diamond or crow's foot reads clearly.
      "elk.spacing.nodeNode": String(40 + apart),
      // Elements no relation joins are packed as apart as related ones.
      "elk.spacing.componentComponent": String(40 + apart),
      "elk.spacing.edgeNode": "24",
      "elk.spacing.edgeEdge": "16",
      "elk.layered.spacing.nodeNodeBetweenLayers": inheritanceOnly
        ? "28"
        : String(100 + room),
      "elk.layered.spacing.edgeNodeBetweenLayers": "28",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "16",
      "elk.spacing.edgeLabel": "6",
      "elk.spacing.labelNode": "12",
      "elk.layered.nodePlacement.strategy": inheritanceOnly
        ? "BRANDES_KOEPF"
        : "NETWORK_SIMPLEX",
      "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
      "elk.layered.nodePlacement.favorStraightEdges": inheritanceOnly
        ? "false"
        : "true",
      "elk.layered.edgeLabels.sideSelection": "SMART_UP",
      // A package's elements wrap round in rows when they would stand in one
      // long line, so its region holds no long empty stretches.
      ...(view.compact
        ? {
            "elk.layered.wrapping.strategy": "MULTI_EDGE",
            "elk.aspectRatio": "1.6",
          }
        : {}),
      "elk.layered.thoroughness": "25",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.cycleBreaking.strategy": "GREEDY",
      "elk.portAlignment.default": "DISTRIBUTED",
      "elk.layered.mergeEdges": "false",
      // A column holds about as many boxes as there are columns, so a model
      // where most things refer to a few (every table to its organization)
      // spreads across the window rather than down one tall column.
      ...(!inheritanceOnly && view.names.length >= 8
        ? {
            "elk.layered.layering.strategy": "COFFMAN_GRAHAM",
            "elk.layered.layering.coffmanGraham.layerBound": String(
              Math.ceil(Math.sqrt(view.names.length)),
            ),
          }
        : {}),
    },
    children: [
      ...view.names.map((name) => {
        const c = classes.get(name);
        const ports = portCounts.get(name);
        const box = nodeAnatomy(captioned(view, c), {
          foldMethods: view.foldMethods,
        });
        const own = [...rowPorts.get(name).values()];
        return {
          id: name,
          ...(own.length
            ? {
                layoutOptions: { "elk.portConstraints": "FIXED_POS" },
                ports: own.map((p) => ({
                  id: p.id,
                  width: 0,
                  height: 0,
                  x: p.side === "EAST" ? box.width : 0,
                  y: p.y,
                  layoutOptions: { "elk.port.side": p.side },
                })),
              }
            : {}),
          width: Math.max(
            box.width,
            view.direction === "DOWN"
              ? (Math.max(ports.left, ports.right) + 1) * PORT_SPACING
              : 0,
          ),
          height: Math.max(
            box.height,
            view.direction === "DOWN"
              ? 0
              : (Math.max(ports.left, ports.right) + 1) * PORT_SPACING,
          ),
        };
      }),
      ...groups.map((g) => ({ id: g.junctionId, width: 0, height: 0 })),
    ],
    edges: routedEdges.map((e) => {
      // A foreign key shows its counts as crow's feet, and its column by the
      // rows it joins: it has no labels.
      if (e.stereotype === "foreign key")
        return { id: e.id, ...ends.get(e.id), labels: [] };
      const name = e.generalization ? e.groupLabel : relationLabel(e);
      return {
        id: e.id,
        ...ends.get(e.id),
        labels: [
          ...(name ? [label(e.id + "-name", name)] : []),
          ...(!e.generalization && knownMultiplicity(e.sourceMultiplicity)
            ? [
                label(
                  e.id + "-tail",
                  e.sourceMultiplicity,
                  e.reversed ? "HEAD" : "TAIL",
                ),
              ]
            : []),
          ...(!e.generalization && knownMultiplicity(e.targetMultiplicity)
            ? [
                label(
                  e.id + "-head",
                  e.targetMultiplicity,
                  e.reversed ? "TAIL" : "HEAD",
                ),
              ]
            : []),
        ],
      };
    }),
  };
  // Try a bounded portfolio of generic placement strategies. Each candidate
  // must satisfy the same geometry and label checks before it can be chosen.
  const baseline = graph.layoutOptions["elk.layered.nodePlacement.strategy"];
  const variants = [
    { strategy: baseline, compact: false },
    { strategy: "NETWORK_SIMPLEX", compact: true },
    { strategy: "BRANDES_KOEPF", compact: true },
    // ELK fails inside its wrapping on some shapes (a table seven others
    // refer to, laid out in columns of three): the rows unwrapped then,
    // only when nothing else could be laid out.
    { strategy: baseline, compact: false, unwrapped: true },
  ];
  let result, check, best, referenceQuality, fallback;
  const candidates = [],
    failures = [];
  for (const { strategy, compact, unwrapped } of variants) {
    if (
      unwrapped &&
      (fallback || !graph.layoutOptions["elk.layered.wrapping.strategy"])
    )
      continue;
    try {
      const input = JSON.parse(JSON.stringify(graph));
      if (unwrapped)
        delete input.layoutOptions["elk.layered.wrapping.strategy"];
      input.layoutOptions["elk.layered.nodePlacement.strategy"] = strategy;
      input.layoutOptions["elk.randomSeed"] = "1";
      if (compact) {
        Object.assign(input.layoutOptions, {
          "elk.layered.compaction.postCompaction.strategy": "EDGE_LENGTH",
          "elk.layered.spacing.nodeNodeBetweenLayers": inheritanceOnly
            ? "28"
            : String(84 + room),
          "elk.layered.spacing.edgeNodeBetweenLayers": "24",
          "elk.layered.spacing.edgeEdgeBetweenLayers": "12",
          "elk.spacing.nodeNode": String(36 + apart),
          "elk.spacing.edgeEdge": "12",
        });
      }
      const candidate = await elk.layout(input);
      if (groups.length)
        alignInheritanceBars(
          candidate,
          groups,
          routedEdges,
          view.direction || "RIGHT",
        );
      placeEndLabels(candidate);
      // A candidate whose labels the checks reject is still kept, in case no
      // other passes: a diagram with a crowded label beats none.
      fallback ||= candidate;
      const verified = geometry(candidate);
      const quality = readability(candidate, groups);
      referenceQuality ||= quality;
      const eligible = ["overlaps", "labelIntersections", "crossings"].every(
        (metric) => quality[metric] <= referenceQuality[metric],
      );
      candidates.push({ strategy, compact, eligible, ...quality });
      if (eligible && (!best || quality.score < best.score)) {
        result = candidate;
        check = verified;
        best = { strategy, compact, ...quality };
      }
    } catch (error) {
      failures.push({ strategy, compact, message: error.message });
    }
  }
  if (!result && fallback) {
    result = fallback;
    check = { width: fallback.width, height: fallback.height, crowded: true };
    best = { strategy: "fallback", ...readability(fallback, groups) };
  }
  if (!result)
    throw Error(
      "No valid orthogonal layout: " +
        failures.map((f) => `${f.strategy}: ${f.message}`).join("; "),
    );
  check.layout = { ...best, candidates, rejected: failures };
  check.nodes = view.names.length;
  check.edges = allEdges.length;
  check.generalizationGroups = groups.length;
  const byRoute = new Map(result.edges.map((e) => [e.id, e]));
  const routingData = new Map(routedEdges.map((e) => [e.id, e]));
  const orientedPoints = (id) => {
    const p = points(byRoute.get(id));
    return routingData.get(id).reversed ? p.reverse() : p;
  };
  const pathOf = (p) =>
    p
      .map(
        (point, i) => (i ? "L" : "M") + round(point.x) + " " + round(point.y),
      )
      .join(" ");
  const labelsOf = (e, source, target) =>
    (e.labels || []).map((l) => ({
      id: l.id,
      text: l.text,
      x: round(l.x),
      y: round(l.y),
      width: round(l.width),
      height: round(l.height),
      kind: l.id.endsWith("-tail")
        ? "source"
        : l.id.endsWith("-head")
          ? "target"
          : "name",
      ...(l.id.endsWith("-tail")
        ? { nodeId: source.id }
        : l.id.endsWith("-head")
          ? { nodeId: target.id }
          : {}),
    }));
  // A relation's own route, or the one it follows.
  const followed = (id) => {
    const twin = twinOf.get(id);
    if (!twin) return orientedPoints(id);
    const p = orientedPoints(twin.id);
    return twin.reversed ? [...p].reverse() : p;
  };
  const diagram = {
    key: view.key,
    title: view.title,
    width: round(result.width),
    height: round(result.height),
    initialFocus: view.focusNames.map((name) => classes.get(name).id),
    nodes: result.children
      .filter((n) => classes.has(n.id))
      .map((n) => {
        const c = classes.get(n.id);
        return {
          id: c.id,
          name: c.name,
          stereotype: c.stereotype,
          ...(c.description ? { description: c.description } : {}),
          isAbstract: c.isAbstract ?? c.abstract,
          ...(view.foldMethods ? { foldMethods: true } : {}),
          ...captions(view, c.id),
          x: round(n.x),
          y: round(n.y),
          width: round(n.width),
          height: round(n.height),
          // Taller than its rows when its relations' ends needed the room:
          // a version drawn on this layout keeps it, and so its routes.
          ...(n.height > boxes.get(n.id).box.height + 0.5
            ? { minHeight: round(n.height) }
            : {}),
          attributes: c.attributes,
          methods: c.methods || [],
          // A folded package's box: the elements it stands for.
          ...(c.members ? { members: c.members } : {}),
        };
      }),
    generalizationGroups: groups.map((g) => ({
      id: g.id,
      type: g.type,
      realization: g.realization,
      name: g.name,
      complete: g.complete,
      disjoint: g.disjoint,
      memberIds: g.memberIds,
      sourceIds: g.sourceIds,
      target: g.target,
      totalMembers: g.totalMembers,
      sourceNames: g.sourceIds.map((id) => classes.get(id).name),
      targetName: classes.get(g.target).name,
      paths: [pathOf(orientedPoints(g.trunkId))],
      labels: labelsOf(byRoute.get(g.trunkId)),
    })),
    edges: allEdges.map((data) => {
      const source = classes.get(data.sourceId),
        target = classes.get(data.targetId);
      const members = memberRoutes.get(data.id);
      return {
        id: data.id,
        type: data.generalization ? "generalization" : "association",
        realization: data.realization,
        source: source.id,
        target: target.id,
        sourceName: source.name,
        targetName: target.name,
        name: data.name || "Generalization",
        stereotype: data.stereotype || "",
        sourceMultiplicity: data.sourceMultiplicity,
        sourceAggregation: data.sourceAggregation,
        targetAggregation: data.targetAggregation,
        targetMultiplicity: data.targetMultiplicity,
        ...(data.navigable ? { navigable: true } : {}),
        // A line of a folded view: how many relations it stands for.
        ...(data.folded ? { folded: data.folded } : {}),
        ...(data.generalization ? {} : rowsOf.get(data.id)),
        ...(twinOf.has(data.id) ? { follows: twinOf.get(data.id) } : {}),
        paths: members
          ? members.map(({ route, group }) =>
              pathOf([
                ...orientedPoints(route.id),
                ...orientedPoints(group.trunkId).slice(1),
              ]),
            )
          : [pathOf(followed(data.id))],
        ...(members
          ? {
              branchPaths: members.map(({ route }) =>
                pathOf(orientedPoints(route.id)),
              ),
            }
          : {}),
        labels:
          members || twinOf.has(data.id)
            ? []
            : labelsOf(byRoute.get(data.id), source, target),
      };
    }),
  };
  // ELK places the boxes; libavoid draws the lines round them where they
  // stand, as it does when someone moves one (see arrange.mjs), with fewer
  // bends and crossings than ELK's own routes and none on top of another.
  return { diagram: routed(diagram), check };
}
/** A scene with its lines routed by libavoid, when the router loaded. */
function routed(diagram) {
  if (!routerReady()) return diagram;
  const { arrangeScene } = require("../../src/canvas/arrange.mjs");
  const scene = widened(arrangeScene, diagram);
  delete scene.offset;
  return scene;
}
/**
 * `diagram` routed by `arrange`, and where its lines crowd a channel between
 * two boxes, the channel widened and the lines routed again.
 */
function widened(arrange, diagram) {
  const { widerChannels } = require("../../src/canvas/arrange.mjs");
  const scene = arrange(diagram);
  const wider = widerChannels(scene);
  return wider ? arrange(diagram, wider) : scene;
}
/** A relation's labels as the flat layout sizes them: its name, and the counts at its ends. */
function edgeLabels(edge) {
  if (edge.stereotype === "foreign key") return [];
  const name = relationLabel(edge);
  return [
    ...(name ? [label(edge.id + "-name", name)] : []),
    ...(knownMultiplicity(edge.sourceMultiplicity)
      ? [label(edge.id + "-tail", edge.sourceMultiplicity, "TAIL")]
      : []),
    ...(knownMultiplicity(edge.targetMultiplicity)
      ? [label(edge.id + "-head", edge.targetMultiplicity, "HEAD")]
      : []),
  ];
}
/** How far a diagram's lines run, end to end, in all. */
function lineLength(d) {
  let length = 0;
  for (const e of d.edges)
    for (const path of e.paths || []) {
      const points = [...path.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)];
      for (let i = 1; i < points.length; i++)
        length +=
          Math.abs(points[i][1] - points[i - 1][1]) +
          Math.abs(points[i][2] - points[i - 1][2]);
    }
  return length;
}
/**
 * A view laid out left to right and top to bottom, when it names no
 * direction, keeping the one that reads larger in a window: a few columns
 * of many elements stand better in rows. Relations that leave their boxes
 * at a row run across, left to right, so a view with them turns only when
 * its lines get much shorter too: a long row of boxes, its lines looping
 * round it, reads better stacked.
 */
async function layoutEitherWay(view, classes, relations, generalizations) {
  const chosen = await layoutOneWay(view, classes, relations, generalizations);
  const { direction, ...laid } = await spreadOut(
    chosen,
    view,
    classes,
    relations,
    generalizations,
  );
  return laid;
}
/**
 * A layout narrower than the window it opens in, its height deciding the
 * zoom, laid out again with more room between its elements side by side
 * (the boxes of a layer going down, the layers going across), as much as
 * keeps the zoom: the room is there, and lines run clearer for it.
 */
const SPREAD = [160, 80];
async function spreadOut(laid, view, classes, relations, generalizations) {
  const { width, height } = laid.diagram;
  if (!width || !height || view.names.length < 4) return laid;
  const fit = fitScale(laid.diagram);
  if (width / height >= 1.2 || fit >= 1) return laid;
  const down = (laid.direction || view.direction) === "DOWN";
  for (const extra of SPREAD) {
    const wider = await layoutFlat(
      {
        ...view,
        direction: down ? "DOWN" : "RIGHT",
        ...(down
          ? { across: (view.across ?? view.room ?? 0) + extra }
          : { room: (view.room ?? 0) + extra }),
      },
      classes,
      relations,
      generalizations,
    ).catch(() => null);
    if (wider && fitScale(wider.diagram) >= fit * 0.98)
      return { ...wider, direction: laid.direction };
  }
  return laid;
}
async function layoutOneWay(view, classes, relations, generalizations) {
  if (view.direction && view.direction !== "AUTO")
    return layoutFlat(view, classes, relations, generalizations);
  const across = await layoutFlat(
    { ...view, direction: "RIGHT" },
    classes,
    relations,
    generalizations,
  );
  if (fitScale(across.diagram) >= 0.6 || view.names.length < 4) return across;
  const byRow = relations.some((r) => {
    const rows = relationRows(
      r,
      classes.get(r.sourceId),
      classes.get(r.targetId),
    );
    return rows.sourceMember || rows.targetMember;
  });
  const down = await layoutFlat(
    { ...view, direction: "DOWN" },
    classes,
    relations,
    generalizations,
  ).catch(() => null);
  if (!down) return across;
  const larger = fitScale(down.diagram) / fitScale(across.diagram);
  const shorter = lineLength(down.diagram) / lineLength(across.diagram);
  const pick = byRow ? larger >= 1 && shorter < 0.75 : larger > 1.15;
  return pick ? { ...down, direction: "DOWN" } : across;
}
/**
 * Each packaged element's package as its box names it: the packages' names
 * without the part they all begin with (`com.shop.billing` and
 * `com.shop.sales` read `billing` and `sales`).
 */
function packageCaptions(view, classes) {
  const byId = new Map(
    view.names
      .filter((id) => classes.get(id)?.namespace)
      .map((id) => [id, classes.get(id).namespace]),
  );
  const shown = new Set(shownNames(view, classes));
  const parts = [
    ...new Set([...byId].filter(([id]) => shown.has(id)).map(([, n]) => n)),
  ].map((n) => n.split("."));
  let common = 0;
  while (
    parts.every((p) => p.length > common + 1 && p[common] === parts[0][common])
  )
    common++;
  return new Map(
    [...byId].map(([id, n]) => [id, n.split(".").slice(common).join(".")]),
  );
}
/**
 * A view laid out: in one piece when it is small or its relations hold it
 * together, or else in its groups (packages, or the groups its relations
 * form), each group compact and the groups apart (see layoutGrouped.cjs).
 *
 * A captured model's packages follow its source folders: there are many,
 * each of a few elements, and drawn as regions they pull related elements
 * far apart. Its elements are laid out in one piece instead, each box naming
 * its package. Packages someone wrote are drawn as regions.
 */
async function layoutDiagram(view, classes, relations, generalizations) {
  // Without the router (its WebAssembly failed to load), ELK's own routes
  // stay.
  await loadRouter().catch(() => {});
  ({ view, generalizations } = baseTypes(view, classes, generalizations));
  ({ view, relations } = hubTables(view, classes, relations));
  const clusters = layoutGroups(view, classes, relations, generalizations);
  if (!clusters.length)
    return layoutEitherWay(view, classes, relations, generalizations);
  if (view.captured && clusters.some((c) => c.name)) {
    const captions = packageCaptions(view, classes);
    const shown = shownNames(view, classes).filter((id) => captions.has(id));
    return layoutEitherWay(
      new Set(shown.map((id) => captions.get(id))).size > 1
        ? { ...view, captions }
        : view,
      classes,
      relations,
      generalizations,
    );
  }
  // The groups' relations are routed round them as any other's.
  const { arrangeScene } = require("../../src/canvas/arrange.mjs");
  const grouped = await layoutGrouped(
    view,
    classes,
    relations,
    generalizations,
    clusters,
    {
      layoutFlat,
      route: (scene) => widened(arrangeScene, scene),
      edgeLabels,
    },
  );
  // Its packages folded, for the overview the reader can switch to.
  const fold = foldPackages(
    view,
    classes,
    relations,
    generalizations,
    clusters,
  );
  if (fold) {
    const folded = await layoutEitherWay(
      fold.view,
      fold.classes,
      fold.relations,
      fold.generalizations,
    ).catch(() => null);
    // Its own key, so the camera keeps its own place in each.
    if (folded)
      grouped.diagram.folded = { ...folded.diagram, key: `${view.key}-folded` };
  }
  return grouped;
}
module.exports = { layoutDiagram, relationLabel, labelSize };
