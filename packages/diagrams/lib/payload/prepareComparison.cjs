// Families: models laid out once together, each shown alone or compared with
// its baseline. A family's members are entries (see prepareEntry): a model with
// its views and semantic content, and a proposal's baseline entry.
const { clone, fingerprint } = require("../fingerprint.cjs");
const { semantic, compareModels } = require("./compareModels.cjs");
const { prepareModel } = require("./buildViewer.cjs");
const { defaultNodeIds } = require("../layout/prepareViews.cjs");
const { relationLabel, labelSize } = require("../layout/layoutDiagram.cjs");
const { knownMultiplicity } = require("../layout/multiplicity.cjs");
const {
  generalizationGroups,
  groupLabel,
} = require("../layout/generalizationGroups.cjs");
const { nodeAnatomy } = require("../../src/canvas/anatomy.mjs");
const { arrangeScene } = require("../../src/canvas/arrange.mjs");
const keyOf = (e) => {
  const { originalId, changeStatus, ...data } = e;
  const id = originalId || e.id;
  data.id = id;
  return `route-${fingerprint([id, semantic(data)]).slice(0, 24)}`;
};
// Each list's items by ID, a later list's version replacing an earlier one in
// its place.
function members(...lists) {
  const out = new Map();
  for (const list of lists) for (const v of list) out.set(v.id, v);
  return [...out.values()];
}
// A changed class lists its proposed members in their order, with each removed
// member kept where it was, so the change view can show what disappears. A
// member new to the class is added, also when it moved from another class.
function changedMembers(before = [], after = [], statuses) {
  const proposed = new Set(after.map((m) => m.id));
  const had = new Set(before.map((m) => m.id));
  const out = after.map((m) => ({
    ...m,
    changeStatus: had.has(m.id) ? statuses.get(m.id) || "unchanged" : "added",
  }));
  let previous = null;
  for (const m of before) {
    if (proposed.has(m.id)) {
      previous = m.id;
      continue;
    }
    const at = previous ? out.findIndex((n) => n.id === previous) + 1 : 0;
    out.splice(at, 0, { ...m, changeStatus: "removed" });
    previous = m.id;
  }
  return out;
}
// What a proposal changes against its baseline, element by element, with the
// evidence of each changed element.
function compareEntries(baseline, entry) {
  const result = compareModels(baseline.semantic, entry.semantic);
  const elements = new Map(
    [
      ...entry.model.classes,
      ...entry.model.relations,
      ...entry.model.generalizations,
    ].map((e) => [e.id, e]),
  );
  const evidenceOf = (id) => {
    const element = elements.get(id);
    return element?.evidence?.length
      ? {
          evidence: element.evidence,
          ...(element.primarySource
            ? { primarySource: element.primarySource }
            : {}),
          ...(element.status ? { status: element.status } : {}),
        }
      : null;
  };
  for (const change of result.changes)
    change.evidence =
      evidenceOf(change.elementId) || evidenceOf(change.ownerId) || null;
  return {
    ...result,
    baseRevision: baseline.revision,
    proposedRevision: entry.revision,
  };
}
// A table lists its foreign keys (SQLite as `foreignKeys`, PostgreSQL as
// constraints of type "f"), and those whose target was captured are its
// relations too, which tell them. Each change keeps only the keys no relation
// shows; a change left with nothing else to tell is the relations'.
const KEY_LISTS = new Set(["foreignKeys", "constraints"]);
function keepUnshownKeys(diff, ...models) {
  const relations = models
    .flatMap((m) => m.relations)
    .filter((r) => Array.isArray(r.columns));
  const names = new Map(
    models.flatMap((m) => m.classes.map((c) => [c.id, c.name])),
  );
  const shown = (table, key) =>
    !!key &&
    typeof key === "object" &&
    relations.some((r) =>
      r.sourceId !== table
        ? false
        : key.type === "f"
          ? r.name === key.name
          : Array.isArray(key.columns) &&
            typeof key.target === "string" &&
            JSON.stringify(r.columns) === JSON.stringify(key.columns) &&
            (r.target === key.target || names.get(r.targetId) === key.target),
    );
  const unshown = (table, cell) =>
    cell.present && Array.isArray(cell.value)
      ? { present: true, value: cell.value.filter((k) => !shown(table, k)) }
      : cell;
  diff.changes = diff.changes.filter((change) => {
    if (change.kind !== "modified" || !change.elementId) return true;
    change.properties = change.properties
      .map((p) =>
        KEY_LISTS.has(p.key)
          ? {
              ...p,
              before: unshown(change.elementId, p.before),
              after: unshown(change.elementId, p.after),
            }
          : p,
      )
      .filter(
        (p) =>
          !KEY_LISTS.has(p.key) ||
          JSON.stringify(p.before) !== JSON.stringify(p.after),
      );
    return change.properties.length > 0;
  });
  diff.counts = Object.fromEntries(
    ["added", "removed", "modified"].map((kind) => [
      kind,
      diff.changes.filter((c) => c.kind === kind).length,
    ]),
  );
}
const ends = (e) => [e.sourceId ?? e.specificId, e.targetId ?? e.generalId];
// The same relation, of the same kind, between the same ends: an association
// that becomes inheritance is a new route.
const sameEnds = (a, b) =>
  a.id === b.id &&
  "specificId" in a === "specificId" in b &&
  ends(a).every((end, i) => end === ends(b)[i]);
const round = (n) => Number(n.toFixed(2));
const pointsOf = (path) => {
  const n = (path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const points = [];
  for (let i = 0; i + 1 < n.length; i += 2) points.push([n[i], n[i + 1]]);
  return points;
};
// The earlier version of a relation the proposal changed in place takes the
// proposal's route with its own name and counts. Each label keeps the place
// of the proposal's; one the proposal has not got sits beside its end of the
// route, or above the middle of its longest segment.
function relabel(edge, relation) {
  if ("specificId" in relation) return edge.labels;
  const texts = {
    name: relationLabel(relation),
    source: knownMultiplicity(relation.sourceMultiplicity)
      ? relation.sourceMultiplicity
      : null,
    target: knownMultiplicity(relation.targetMultiplicity)
      ? relation.targetMultiplicity
      : null,
  };
  const routes = edge.paths.map(pointsOf);
  return Object.entries(texts)
    .filter(([, text]) => text)
    .map(([kind, text]) => {
      const size = labelSize(text, kind !== "name");
      const at = edge.labels.find((l) => l.kind === kind);
      if (at)
        return {
          ...at,
          text,
          ...size,
          x: round(at.x + (at.width - size.width) / 2),
        };
      let center;
      if (kind === "name") {
        const segments = routes.flatMap((points) =>
          points.slice(1).map((p, i) => [points[i], p]),
        );
        const [a, b] = segments.sort(
          ([a1, b1], [a2, b2]) =>
            Math.abs(b2[0] - a2[0]) +
            Math.abs(b2[1] - a2[1]) -
            Math.abs(b1[0] - a1[0]) -
            Math.abs(b1[1] - a1[1]),
        )[0];
        center = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - size.height / 2 - 4];
      } else {
        const points =
          kind === "source" ? routes[0] : [...routes.at(-1)].reverse();
        const [end, next] = points;
        const dx = Math.sign(next[0] - end[0]),
          dy = Math.sign(next[1] - end[1]);
        center = [end[0] + dx * 22 + dy * 16, end[1] + dy * 22 - dx * 16];
      }
      return {
        id: `${edge.id}-${kind === "name" ? "name" : kind === "source" ? "tail" : "head"}`,
        text,
        ...size,
        x: round(center[0] - size.width / 2),
        y: round(center[1] - size.height / 2),
        kind,
        ...(kind === "name"
          ? {}
          : { nodeId: kind === "source" ? edge.source : edge.target }),
      };
    });
}
// Comparisons keep the document's authored views (falling back to the
// baseline's), so a focused view stays focused. Removed classes join a view
// when the baseline showed them there or they were connected to its classes.
// Classes outside every authored view appear in an extra all-elements view.
// `classIds` are the baseline's and the proposal's classes; `routes` the laid
// out routes they draw.
function comparisonViews(entry, baseline, classIds, before, after, routes) {
  const ids = new Set(classIds);
  const all = {
    key: "comparison",
    label: "Model",
    title: entry.model.title,
    nodeIds: [...ids],
    mergeGeneralizations: false,
  };
  const authored = entry.views.length ? entry.views : baseline.views;
  if (!authored?.length) return [all];
  const afterIds = new Set(after.classes.map((c) => c.id));
  const removed = before.classes
    .map((c) => c.id)
    .filter((id) => !afterIds.has(id));
  const beforeEdges = [
    ...before.relations.map((r) => [r.sourceId, r.targetId]),
    ...before.generalizations.map((g) => [g.specificId, g.generalId]),
  ];
  const afterRouteIds = new Set(
    [...after.relations, ...after.generalizations].map((e) => e.id),
  );
  const views = authored.map((view) => {
    const baselineView = baseline.views?.find((v) => v.key === view.key);
    const members = new Set(view.nodeIds.filter((id) => ids.has(id)));
    for (const id of removed)
      if (
        baselineView?.nodeIds.includes(id) ||
        beforeEdges.some(
          ([a, b]) =>
            (a === id && members.has(b)) || (b === id && members.has(a)),
        )
      )
        members.add(id);
    const nodeIds = [...members];
    const columns = view.columns
      ?.map((column) => column.filter((id) => members.has(id)))
      .filter((column) => column.length);
    const placed = new Set(columns?.flat());
    const unplaced = nodeIds.filter((id) => !placed.has(id));
    const focusIds = view.focusIds?.filter((id) => members.has(id));
    const edgeIds = view.edgeIds
      ? [...routes]
          .filter(
            ([, e]) =>
              (view.edgeIds.includes(e.id) || !afterRouteIds.has(e.id)) &&
              members.has(e.sourceId ?? e.specificId) &&
              members.has(e.targetId ?? e.generalId),
          )
          .map(([key]) => key)
      : undefined;
    return {
      key: view.key,
      label: view.label,
      title: view.title || entry.model.title,
      nodeIds,
      ...(columns?.length
        ? { columns: unplaced.length ? [...columns, unplaced] : columns }
        : {}),
      ...(focusIds?.length ? { focusIds } : {}),
      ...(edgeIds ? { edgeIds } : {}),
      ...(view.direction ? { direction: view.direction } : {}),
      mergeGeneralizations: false,
    };
  });
  const usable = views.filter((v) => v.nodeIds.length);
  const covered = new Set(usable.flatMap((v) => v.nodeIds));
  if (!usable.length || [...ids].some((id) => !covered.has(id))) {
    let key = all.key;
    while (usable.some((v) => v.key === key)) key += "-all";
    usable.push({
      ...all,
      key,
      label: usable.length ? "All elements" : "Model",
    });
  }
  return usable;
}
// A capture in a family shows its own views, or else the classes it shows
// alone (all but its datatypes and enumerations) in one view keyed as its
// proposals' combined view is, so switching keeps the view. As in those views,
// its inheritance is drawn as separate arrows rather than joined: the shared
// layout routes each member's generalizations alike.
// `laidKey` names the laid out route a relation of the capture is drawn on.
function captureViews(entry, model, laidKey) {
  const ids = new Set(model.classes.map((c) => c.id));
  const views = entry.views
    .map((view) => {
      const nodeIds = view.nodeIds.filter((id) => ids.has(id));
      const shown = new Set(nodeIds);
      return {
        key: view.key,
        label: view.label,
        title: view.title || entry.model.title,
        nodeIds,
        ...(view.columns ? { columns: view.columns } : {}),
        ...(view.focusIds?.length ? { focusIds: view.focusIds } : {}),
        ...(view.edgeIds
          ? {
              edgeIds: [
                ...new Set(
                  [...model.relations, ...model.generalizations]
                    .filter(
                      (e) =>
                        view.edgeIds.includes(e.id) &&
                        shown.has(e.sourceId ?? e.specificId) &&
                        shown.has(e.targetId ?? e.generalId),
                    )
                    .map(laidKey),
                ),
              ],
            }
          : {}),
        ...(view.direction ? { direction: view.direction } : {}),
        mergeGeneralizations: false,
      };
    })
    .filter((view) => view.nodeIds.length);
  return views.length
    ? views
    : [
        {
          key: "comparison",
          label: "Model",
          title: entry.model.title,
          nodeIds: defaultNodeIds(model),
          mergeGeneralizations: false,
        },
      ];
}
// The shared layout draws each view once over every member's version of it:
// their classes in the order the members list them, the routes any of them
// draws (all of them once one draws every route), and the first member's
// columns and direction. Classes no column ranks take ranks of their own
// after the columns, apart from the classes they connect to.
function mergeViews(lists, routes) {
  if (lists.length === 1) return lists[0];
  const merged = new Map();
  for (const views of lists)
    for (const view of views) {
      const into = merged.get(view.key);
      if (!into) {
        merged.set(view.key, { ...view, nodeIds: [...view.nodeIds] });
        continue;
      }
      for (const id of view.nodeIds)
        if (!into.nodeIds.includes(id)) into.nodeIds.push(id);
      if (into.edgeIds && view.edgeIds)
        into.edgeIds = [...new Set([...into.edgeIds, ...view.edgeIds])];
      else delete into.edgeIds;
      into.columns ??= view.columns;
      into.direction ??= view.direction;
    }
  return [...merged.values()].map(({ columns, focusIds, ...view }) => {
    const shown = new Set(view.nodeIds);
    const ranked = columns
      ?.map((column) => column.filter((id) => shown.has(id)))
      .filter((column) => column.length);
    const focus = focusIds?.filter((id) => shown.has(id));
    if (!ranked?.length)
      return { ...view, ...(focus?.length ? { focusIds: focus } : {}) };
    const placed = new Set(ranked.flat());
    const rank = new Map();
    for (const id of view.nodeIds.filter((id) => !placed.has(id))) {
      const taken = new Set(
        [...routes.values()]
          .map(ends)
          .filter((pair) => pair.includes(id))
          .map(([a, b]) => rank.get(a === id ? b : a)),
      );
      let next = 0;
      while (taken.has(next)) next++;
      rank.set(id, next);
    }
    const extra = [...new Set(rank.values())]
      .sort((a, b) => a - b)
      .map((n) => [...rank].filter(([, r]) => r === n).map(([id]) => id));
    return {
      ...view,
      columns: [...ranked, ...extra],
      ...(focus?.length ? { focusIds: focus } : {}),
    };
  });
}
// A state of a comparison drawn on the layout of both its versions: its boxes
// sized for its own members, the packages that still hold one of its
// elements, its inheritance joined into trees again, and every relation
// routed afresh round only the boxes it shows, so no line detours round an
// element that is not there.
// Whether `edge` of a state can take `match`'s route from another state of
// the same layout: it joins the same boxes, where they sit alike, at the same
// rows, and its labels are as large.
// `d` moved by (dx, dy).
const shiftPath = (d, dx, dy) => {
  let i = 0;
  return d.replace(/-?\d+(?:\.\d+)?/g, (n) =>
    String(Math.round((Number(n) + (i++ % 2 ? dy : dx)) * 100) / 100),
  );
};
function sameRoute(edge, match, boxes, matchBoxes) {
  if (
    !match?.paths?.length ||
    match.source !== edge.source ||
    match.target !== edge.target ||
    match.sourceMember !== edge.sourceMember ||
    match.targetMember !== edge.targetMember
  )
    return false;
  const alike = (id) => {
    const a = boxes.get(id),
      b = matchBoxes.get(id);
    return (
      a &&
      b &&
      a.x === b.x &&
      a.y === b.y &&
      a.width === b.width &&
      a.height === b.height
    );
  };
  if (!alike(edge.source) || !alike(edge.target)) return false;
  const own = edge.labels || [],
    theirs = match.labels || [];
  return (
    own.length === theirs.length &&
    own.every(
      (l, i) =>
        l.kind === theirs[i].kind && Math.abs(l.width - theirs[i].width) < 1,
    )
  );
}
// A state's scene on the shared layout: its boxes sized to what it shows, its
// generalization trees rebuilt for its own classes and its relations routed
// among its own boxes alone. `frame` ties the states of one comparison
// together: the first state settled (the change view, which holds every
// box) records its scene and where it moved it; the others sit where it put
// its boxes, and a relation they draw alike keeps its route, so moving
// between the states moves only what changed.
function settleState(template, foldMethods, frame) {
  const reuse = frame?.scene;
  const sx = frame?.offset?.x || 0,
    sy = frame?.offset?.y || 0;
  const nodes = template.nodes.map((n) => ({
    ...n,
    x: n.x + sx,
    y: n.y + sy,
    ...(foldMethods ? { foldMethods: true } : {}),
    height: nodeAnatomy(n, { foldMethods, width: n.width }).height,
  }));
  const shown = new Set(nodes.map((n) => n.id));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // The other scene may have been moved as a whole (to keep its margins):
  // its boxes and routes are read back to this one's place.
  const common = (reuse?.nodes || []).find((n) => byId.has(n.id));
  const dx = common ? byId.get(common.id).x - common.x : 0,
    dy = common ? byId.get(common.id).y - common.y : 0;
  const reuseBoxes = new Map(
    (reuse?.nodes || []).map((n) => [n.id, { ...n, x: n.x + dx, y: n.y + dy }]),
  );
  const reuseEdges = new Map(
    (reuse?.edges || [])
      .filter((e) => !e.branchPaths?.length)
      .map((e) => [e.id, e]),
  );
  const packages = (template.packages || [])
    .filter((p) => (p.members || []).some((id) => shown.has(id)))
    .map((p) => ({ ...p, x: p.x + sx, y: p.y + sy }));
  const inheritance = template.edges
    .filter((e) => e.type === "generalization")
    .map((e) => ({
      id: e.id,
      specificId: e.source,
      generalId: e.target,
      realization: e.realization,
    }));
  const groups = generalizationGroups(
    {
      names: [...shown],
      edges: template.edges.filter((e) => e.type !== "generalization"),
      mergeGeneralizations: true,
    },
    inheritance,
  );
  const member = new Map();
  for (const g of groups)
    for (const id of g.memberIds) member.set(id, (member.get(id) || 0) + 1);
  const scene = {
    ...template,
    nodes,
    ...(template.packages ? { packages } : {}),
    generalizationGroups: groups.map((g) => {
      const label = groupLabel(g);
      return {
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
        sourceNames: g.sourceIds.map((id) => byId.get(id).name),
        targetName: byId.get(g.target).name,
        paths: [],
        labels: label
          ? [
              {
                id: `${g.id}-name`,
                text: label,
                x: 0,
                y: 0,
                ...labelSize(label),
                kind: "name",
              },
            ]
          : [],
      };
    }),
    edges: template.edges.map((e) => {
      if (member.has(e.id))
        return {
          ...e,
          paths: Array(member.get(e.id)).fill(""),
          branchPaths: Array(member.get(e.id)).fill(""),
          labels: [],
        };
      const match = reuseEdges.get(e.id);
      if (sameRoute(e, match, byId, reuseBoxes))
        return {
          ...e,
          paths: match.paths.map((d) => shiftPath(d, dx, dy)),
          labels: (e.labels || []).map((l, i) => ({
            ...l,
            x: match.labels[i].x + dx,
            y: match.labels[i].y + dy,
          })),
        };
      return { ...e, paths: [] };
    }),
  };
  const routed = arrangeScene(scene, {}, reuse ? {} : { rerouteAll: true });
  if (frame && !reuse)
    Object.assign(frame, { scene: routed, offset: routed.offset });
  delete routed.offset;
  return routed;
}
// A family: models laid out together, at least one of them compared with a
// baseline. Its members are of one profile. They take part by key, so any
// order lays the family out alike.
function familyMembers(entries) {
  const sorted = [...entries].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0,
  );
  const proposals = sorted.filter((e) => e.baseline);
  const captures = sorted.filter((e) => !e.baseline);
  const profile = (e) => e.model.document?.profile;
  if (
    !proposals.length ||
    sorted.some(
      (e) =>
        profile(e) !== profile(proposals[0]) ||
        (e.baseline && profile(e.baseline) !== profile(e)),
    )
  )
    throw new Error(
      "FAMILY_INPUT: a family is models of one kind, at least one compared with its baseline",
    );
  return { proposals, captures };
}
// A family's members are laid out each on its own: a capture as it is, a
// proposal or a capture compared with an earlier one on the layout of both
// its versions. Laid out together, every member would keep room for
// elements only another has, and the larger the family the emptier each
// member would be. The viewer moves the elements a member shares with the
// last one shown into their new places.
async function layoutFamily({ entries, slug, includeArtifacts }) {
  familyMembers(entries);
  const members = [];
  for (const entry of entries)
    members.push(
      entry.baseline
        ? (await layoutTogether({ entries: [entry], slug, includeArtifacts }))
            .members[0]
        : await prepareModel({
            model: entry.model,
            settings: entry.views.length ? entry.views : undefined,
            scenarios: entry.scenarios,
            source: entry.source,
            slug,
            includeArtifacts,
          }),
    );
  return { members };
}
// One comparison laid out once over both its versions, so its baseline, its
// own version and its changes keep their elements in the same places.
async function layoutTogether({ entries, slug, includeArtifacts }) {
  const { proposals, captures } = familyMembers(entries);
  const profile = proposals[0].model.document?.profile;
  const reviews = proposals.map((entry) => {
    const baseline = entry.baseline,
      before = clone(baseline.model),
      after = clone(entry.model);
    const diff = compareEntries(baseline, entry);
    if (profile === "database") keepUnshownKeys(diff, before, after);
    for (const model of [before, after])
      model.document = {
        ...(model.document || {}),
        comparison: { ...(model.document?.comparison || {}), changes: diff },
      };
    const statuses = new Map(diff.changes.map((c) => [c.elementId, c.kind]));
    for (const c of diff.changes)
      if (c.ownerId && c.ownerId !== "$model" && !statuses.has(c.ownerId))
        statuses.set(c.ownerId, "modified");
    return { entry, baseline, before, after, diff, statuses };
  });
  const captured = captures.map((entry) => ({ entry, model: entry.model }));
  // The models members are compared with, and the members' own: the layout
  // holds every version of each class and route.
  const befores = [
    ...captured.map((c) => c.model),
    ...reviews
      .filter((r) => !captures.includes(r.baseline))
      .map((r) => r.before),
  ];
  const afters = reviews.map((r) => r.after);
  // A relation is laid out once for every version that keeps its ends (a
  // proposal changed its name or a count in place): on the first proposal's
  // version, or else the baseline's. A second route would bend other
  // relations around a line no state draws, and two loops on one class may
  // leave no readable placement.
  const groupOf = (e) =>
    JSON.stringify([e.originalId || e.id, "specificId" in e, ...ends(e)]);
  const representative = new Map();
  for (const model of [...afters, ...befores])
    for (const e of [...model.relations, ...model.generalizations])
      if (!representative.has(groupOf(e)))
        representative.set(groupOf(e), keyOf(e));
  const laidKey = (e) => representative.get(groupOf(e)) ?? keyOf(e);
  const routes = new Map();
  for (const e of [
    ...befores.flatMap((before) => before.relations),
    ...afters.flatMap((after) => after.relations),
    ...befores.flatMap((before) => before.generalizations),
    ...afters.flatMap((after) => after.generalizations),
  ])
    if (laidKey(e) === keyOf(e)) routes.set(keyOf(e), e);
  const versions = [...befores, ...afters];
  const union = {
    ...clone(afters[0]),
    classes: members(...versions.map((m) => m.classes)).map((c) => {
      const own = versions
        .map((m) => m.classes.find((n) => n.id === c.id))
        .filter(Boolean);
      return {
        ...c,
        // The longest name sizes the box, so every version's fits.
        name: own.reduce(
          (name, v) => (v.name.length >= name.length ? v.name : name),
          "",
        ),
        attributes: members(...own.map((v) => v.attributes || [])),
        methods: members(...own.map((v) => v.methods || [])),
        measureMembers: own.flatMap((v) => [
          ...(v.attributes || []),
          ...(v.methods || []),
        ]),
      };
    }),
    relations: [...routes]
      .filter(([, e]) => "sourceId" in e)
      .map(([key, e]) => ({ ...e, id: key })),
    generalizations: [...routes]
      .filter(([, e]) => "specificId" in e)
      .map(([key, e]) => ({ ...e, id: key })),
    partitions: [],
  };
  for (const r of reviews) {
    const own = new Set(
      [
        ...r.before.relations,
        ...r.after.relations,
        ...r.before.generalizations,
        ...r.after.generalizations,
      ].map(laidKey),
    );
    r.views = comparisonViews(
      r.entry,
      r.baseline,
      members(r.before.classes, r.after.classes).map((c) => c.id),
      r.before,
      r.after,
      new Map([...routes].filter(([key]) => own.has(key))),
    );
  }
  for (const c of captured) c.views = captureViews(c.entry, c.model, laidKey);
  const prepared = new Map();
  if (!union.classes.length) {
    for (const r of reviews) {
      const p = await prepareModel({
        model: r.after,
        scenarios: r.entry.scenarios,
        source: r.entry.source,
        slug,
        includeArtifacts,
      });
      p.payload.comparison = {
        baseline: { model: r.before, views: [] },
        changes: r.diff,
        conflicts: [],
      };
      prepared.set(r.entry, p);
    }
    for (const c of captured)
      prepared.set(
        c.entry,
        await prepareModel({
          model: c.model,
          scenarios: c.entry.scenarios,
          source: c.entry.source,
          slug,
          includeArtifacts,
        }),
      );
    return { members: entries.map((e) => prepared.get(e)) };
  }
  // Shared union positions avoid camera/layout jumps. Relations remain separate
  // during comparison so changed endpoints and overlapping set membership are
  // unambiguous. Only the views' scenes are kept.
  union.validation = clone(afters[0].validation);
  const shared = await prepareModel({
    model: union,
    settings: mergeViews(
      [...reviews.map((r) => r.views), ...captured.map((c) => c.views)],
      routes,
    ),
    slug,
    includeArtifacts: false,
  });
  // A member's state shows its own views of the shared layout, restricted to
  // its classes and routes; `statuses` marks a proposal's change view.
  async function state(model, entry, views, statuses = null, frames = null) {
    const ownClasses = new Map(model.classes.map((c) => [c.id, c]));
    const ownRoutes = new Map(
      [...model.relations, ...model.generalizations].map((e) => [keyOf(e), e]),
    );
    const routeFilters = new Map(
      views.filter((v) => v.edgeIds).map((v) => [v.key, new Set(v.edgeIds)]),
    );
    const provider = async (view) => {
      const sharedView =
        shared.payload.views.find((v) => v.key === view.key) ||
        shared.payload.views[0];
      const template = clone(sharedView.diagram);
      template.title = view.title;
      // The shared view holds every member's version of it, so a member shows
      // the classes its own view lists, as it does alone, and only the routes
      // between them.
      const visible = new Set(view.names);
      const shows = (e) => visible.has(e.source) && visible.has(e.target);
      const allowed = routeFilters.get(view.key);
      const drawn = (key) => !allowed || allowed.has(key);
      template.nodes = template.nodes
        .filter((n) => visible.has(n.id))
        .map((n) => {
          const own = ownClasses.get(n.id);
          return {
            ...n,
            name: own.name,
            stereotype: own.stereotype,
            isAbstract: own.isAbstract ?? own.abstract,
            attributes: own.attributes,
            methods: own.methods || [],
            ...(statuses
              ? { changeStatus: statuses.get(n.id) || "unchanged" }
              : {}),
          };
        });
      // This state's version of a relation laid out on another version's
      // route takes that route.
      const laidOut = new Set(template.edges.map((e) => e.id));
      const inPlace = [];
      for (const [key, own] of ownRoutes) {
        if (laidOut.has(key)) continue;
        const original = { ...own, id: own.originalId || own.id };
        const match = template.edges.find(
          (e) => !ownRoutes.has(e.id) && sameEnds(routes.get(e.id), original),
        );
        if (match && drawn(match.id) && shows(match))
          inPlace.push({
            ...match,
            id: key,
            realization: own.realization,
            name: own.name || "Generalization",
            stereotype: own.stereotype || "",
            sourceMultiplicity: own.sourceMultiplicity,
            sourceAggregation: own.sourceAggregation,
            targetAggregation: own.targetAggregation,
            targetMultiplicity: own.targetMultiplicity,
            navigable: own.navigable,
            labels: relabel({ ...match, id: key }, own),
          });
      }
      template.edges = [
        ...template.edges.filter(
          (e) => ownRoutes.has(e.id) && drawn(e.id) && shows(e),
        ),
        ...inPlace,
      ].map((e) => {
        const original = ownRoutes.get(e.id);
        return {
          ...e,
          id: original.id,
          ...(original.originalId ? { originalId: original.originalId } : {}),
          sourceName: ownClasses.get(e.source).name,
          targetName: ownClasses.get(e.target).name,
          ...(statuses
            ? {
                changeStatus:
                  original.changeStatus ||
                  statuses.get(original.originalId || original.id) ||
                  "unchanged",
              }
            : {}),
        };
      });
      Object.assign(
        template,
        settleState(
          template,
          model.document?.profile === "code",
          frames &&
            (frames.get(view.key) || frames.set(view.key, {}).get(view.key)),
        ),
      );
      const focus = view.focusNames.filter((id) => ownClasses.has(id));
      // The change view opens on what changed when the whole view is too
      // large to read at once.
      const changed = statuses
        ? template.nodes
            .filter((n) => n.changeStatus !== "unchanged")
            .map((n) => n.id)
        : [];
      template.initialFocus = changed.length
        ? changed
        : focus.length
          ? focus
          : template.nodes.slice(0, 3).map((n) => n.id);
      return { diagram: template, check: { valid: true, issues: [] } };
    };
    // Each state shows the shared views restricted to its own classes. Route
    // filters and columns already shaped the shared layout used as template.
    const stateSettings = views
      .map(({ edgeIds, columns, focusIds, ...view }) => {
        const nodeIds = view.nodeIds.filter((id) => ownClasses.has(id));
        const focus = focusIds?.filter((id) => ownClasses.has(id));
        return {
          ...view,
          nodeIds,
          ...(focus?.length ? { focusIds: focus } : {}),
        };
      })
      .filter((view) => view.nodeIds.length);
    return prepareModel({
      model: { ...model, validation: clone(model.validation) },
      settings: stateSettings.length ? stateSettings : undefined,
      scenarios: entry.scenarios,
      source: entry.source,
      slug,
      includeArtifacts,
      diagramProvider: provider,
    });
  }
  for (const r of reviews) {
    const { entry, before, after, diff, statuses } = r;
    const memberStatuses = new Map(
      diff.changes
        .filter((c) => c.elementId && c.ownerId)
        .map((c) => [c.elementId, c.kind]),
    );
    const changedModel = {
      ...clone(after),
      classes: members(before.classes, after.classes).map((c) => {
        const a = before.classes.find((n) => n.id === c.id),
          b = after.classes.find((n) => n.id === c.id);
        const changeStatus = statuses.get(c.id) || "unchanged";
        return {
          ...c,
          changeStatus,
          // Members of added, removed and unchanged classes share their class's
          // status; a changed class marks each of its own.
          ...(a && b && changeStatus === "modified"
            ? {
                attributes: changedMembers(
                  a.attributes,
                  b.attributes,
                  memberStatuses,
                ),
                methods: changedMembers(
                  a.methods || [],
                  b.methods || [],
                  memberStatuses,
                ),
              }
            : {}),
        };
      }),
      relations: clone(after.relations).map((rel) => ({
        ...rel,
        changeStatus: statuses.get(rel.id) || "unchanged",
      })),
      generalizations: clone(after.generalizations).map((g) => ({
        ...g,
        changeStatus: statuses.get(g.id) || "unchanged",
      })),
      sources: members(before.sources, after.sources),
    };
    // Retain replaced routes as well as deleted IDs. Alternate routes need
    // unique presentation IDs while keeping the semantic identity for inspection.
    const routeIds = new Set(
      [
        ...before.relations,
        ...after.relations,
        ...before.generalizations,
        ...after.generalizations,
        ...changedModel.classes,
      ].map((e) => e.id),
    );
    const currentIds = new Set(
      [
        ...after.relations,
        ...after.generalizations,
        ...changedModel.classes,
      ].map((e) => e.id),
    );
    const proposedRoutes = [...after.relations, ...after.generalizations];
    const proposedKeys = new Set(proposedRoutes.map(keyOf));
    const proposedById = new Map(proposedRoutes.map((e) => [e.id, e]));
    for (const [kind, old] of [
      ["relations", before.relations],
      ["generalizations", before.generalizations],
    ])
      for (const e of old)
        // A relation that kept its ends only changed what it says (a count,
        // a name): the proposal's route shows it, marked as changed.
        if (
          !proposedKeys.has(keyOf(e)) &&
          !(proposedById.has(e.id) && sameEnds(proposedById.get(e.id), e))
        ) {
          let id = e.id;
          if (currentIds.has(e.id)) {
            id = `previous:${keyOf(e)}`;
            while (routeIds.has(id)) id += ":old";
          }
          routeIds.add(id);
          changedModel[kind].push({
            ...e,
            id,
            originalId: e.id,
            changeStatus: "removed",
          });
        }
    // The change view holds both versions; the proposal and its baseline
    // take its routes wherever they draw a relation alike.
    const frames = new Map();
    const changes = await state(changedModel, entry, r.views, statuses, frames);
    const proposed = await state(after, entry, r.views, null, frames),
      base = await state(before, r.baseline, r.views, null, frames);
    proposed.payload.comparison = {
      baseline: {
        model: base.model,
        views: base.payload.views,
        exports: base.payload.exports,
      },
      changeView: {
        model: changes.model,
        views: changes.payload.views,
        exports: changes.payload.exports,
      },
      changes: diff,
      conflicts: [],
    };
    if (includeArtifacts) {
      for (const [name, content] of base.artifacts)
        if (name.endsWith(".svg"))
          proposed.artifacts.set(
            name.replace(`${slug}-`, `${slug}-baseline-`),
            content,
          );
      for (const [name, content] of changes.artifacts)
        if (name.endsWith(".svg"))
          proposed.artifacts.set(
            name.replace(`${slug}-`, `${slug}-changes-`),
            content,
          );
    }
    prepared.set(entry, proposed);
  }
  for (const c of captured)
    prepared.set(c.entry, await state(c.model, c.entry, c.views));
  return { members: entries.map((e) => prepared.get(e)) };
}
async function prepareComparison({ entry, slug, includeArtifacts }) {
  const { members } = await layoutFamily({
    entries: [entry],
    slug,
    includeArtifacts,
  });
  return members[0];
}
/**
 * Lays a family out once: models of one kind, each shown alone or compared
 * with its baseline. Each member's state comes from that one layout, so
 * classes and routes keep their places from one member to the next. Returns
 * each entry's prepared viewer in the order given, with `payload.family` set
 * to `key`.
 */
async function prepareEntries({
  entries,
  key,
  slug = "model",
  includeArtifacts = false,
}) {
  if (!/^[A-Za-z0-9_-]+$/.test(slug)) throw new Error("Invalid artifact slug");
  const family = await layoutFamily({ entries, slug, includeArtifacts });
  for (const member of family.members) member.payload.family = key;
  return { key, members: family.members };
}
module.exports = {
  prepareComparison,
  prepareEntries,
};
