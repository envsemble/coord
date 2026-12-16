var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/viewer/DiagramViewer.jsx
import { useMemo as useMemo7, useRef as useRef6, useState as useState10 } from "react";

// src/canvas/DiagramCanvas.jsx
import {
  forwardRef,
  memo as memo2,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect as useLayoutEffect3,
  useRef as useRef3,
  useState as useState2
} from "react";

// src/canvas/UMLDiagram.jsx
import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

// src/canvas/interaction.js
var sameTarget = (a, b) => a === b || !!a && !!b && a.kind === b.kind && a.id === b.id;
function readTarget(element) {
  const item = element?.closest?.("[data-element-kind]");
  return item ? { kind: item.dataset.elementKind, id: item.dataset.elementId } : null;
}
var indexes = /* @__PURE__ */ new WeakMap();
function interactionIndex(diagram) {
  if (indexes.has(diagram)) return indexes.get(diagram);
  const nodes = new Map(diagram.nodes.map((node) => [node.id, node]));
  const edges = /* @__PURE__ */ new Map();
  const incident = /* @__PURE__ */ new Map();
  const groups = /* @__PURE__ */ new Map();
  const groupsByEdge = /* @__PURE__ */ new Map();
  const append = (map, id, value) => {
    if (!map.has(id)) map.set(id, /* @__PURE__ */ new Set());
    map.get(id).add(value);
  };
  for (const edge of diagram.edges) {
    edges.set(edge.id, edge);
    append(incident, edge.source, edge);
    append(incident, edge.target, edge);
  }
  for (const group of diagram.generalizationGroups || []) {
    groups.set(group.id, group);
    for (const id of group.memberIds) append(groupsByEdge, id, group.id);
  }
  const index2 = { nodes, edges, incident, groups, groupsByEdge };
  indexes.set(diagram, index2);
  return index2;
}
function focusedElements(diagram, target) {
  if (!target) return null;
  const nodes = /* @__PURE__ */ new Set();
  const edges = /* @__PURE__ */ new Set();
  const groups = /* @__PURE__ */ new Set();
  const index2 = interactionIndex(diagram);
  if (target.kind === "node") {
    if (!index2.nodes.has(target.id)) return null;
    nodes.add(target.id);
    for (const edge of index2.incident.get(target.id) || []) {
      edges.add(edge.id);
      nodes.add(edge.source);
      nodes.add(edge.target);
    }
  } else if (target.kind === "group") {
    const group = index2.groups.get(target.id);
    if (!group) return null;
    group.memberIds.forEach((id) => edges.add(id));
    group.sourceIds.forEach((id) => nodes.add(id));
    nodes.add(group.target);
  } else {
    const edge = index2.edges.get(target.id);
    if (!edge) return null;
    edges.add(edge.id);
    nodes.add(edge.source);
    nodes.add(edge.target);
  }
  for (const id of edges)
    for (const groupId of index2.groupsByEdge.get(id) || []) groups.add(groupId);
  return { nodes, edges, groups, primary: target };
}
function elementClass(kind, id, focus, selected) {
  const target = { kind, id };
  const classes = ["diagram-element", kind === "node" ? "node" : "edge"];
  if (focus)
    classes.push(
      focus[kind === "node" ? "nodes" : kind === "group" ? "groups" : "edges"]?.has(id) ? "highlighted" : "dimmed"
    );
  if (sameTarget(target, focus?.primary)) classes.push("primary");
  if (sameTarget(target, selected)) classes.push("selected");
  return classes.join(" ");
}
function interactionProps(target, handlers, focusable = true) {
  if (!handlers) return {};
  return {
    onPointerEnter: () => handlers.onHover(target),
    onPointerLeave: (event) => handlers.onHover(readTarget(event.relatedTarget)),
    onClick: (e) => {
      e.stopPropagation();
      handlers.onActivate(target, e);
    },
    ...focusable ? {
      role: "button",
      tabIndex: 0,
      onFocus: () => handlers.onFocus(target),
      onBlur: () => handlers.onFocus(null),
      onKeyDown: (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          handlers.onActivate(target, e);
        }
      }
    } : {}
  };
}

// src/canvas/anatomy.mjs
var ROW = 18;
var HEADER = 32;
var HEADER_WITH_KIND = 44;
var BODY_PAD = 5;
var PAD_X = 10;
var KEY_GUTTER = 24;
var TYPE_GAP = 14;
var MIN_WIDTH = 150;
var MAX_WIDTH = 300;
var MAX_ROWS = 16;
var NAME_SIZE = 13.5;
var KIND_SIZE = 10.5;
var ROW_SIZE = 12;
var NARROW = new Set("ijlI.,:;'|!()[]{}`ft1 ".split(""));
var WIDE = new Set("mwMW@%".split(""));
function charWidth(c) {
  if (NARROW.has(c)) return c === " " ? 0.27 : 0.3;
  if (WIDE.has(c)) return 0.86;
  if (c >= "A" && c <= "Z") return 0.64;
  if (c >= "0" && c <= "9") return 0.56;
  if (c === "_" || c === "<" || c === ">" || c === "=") return 0.56;
  return 0.53;
}
function textWidth(text, size, bold = false) {
  let em = 0;
  for (const c of text) em += charWidth(c);
  return em * size * (bold ? 1.06 : 1);
}
function fitText(text, width, size, bold = false) {
  if (textWidth(text, size, bold) <= width) return text;
  const ellipsis = textWidth("\u2026", size, bold);
  let used = 0, end = 0;
  const chars = [...text];
  for (; end < chars.length; end++) {
    const w = charWidth(chars[end]) * size * (bold ? 1.06 : 1);
    if (used + w + ellipsis > width) break;
    used += w;
  }
  return chars.slice(0, end).join("").trimEnd() + "\u2026";
}
function shortType(type) {
  if (!type) return "";
  return String(type).replace(
    /\b(?:[a-z_$][\w$]*\.)+(?=[A-Za-z_$][\w$]*)/g,
    ""
  );
}
function kindLabel(node) {
  if (node.stereotype === "interface") return "interface";
  if (node.stereotype === "enum") return "enum";
  if (node.stereotype === "object") return null;
  if (node.isAbstract) return "abstract";
  return null;
}
function kindOf(node) {
  if (node.stereotype === "table") return "table";
  if (node.stereotype === "interface") return "interface";
  if (node.stereotype === "enum") return "enum";
  if (node.stereotype === "object") return "object";
  if (node.isAbstract) return "abstract";
  return "class";
}
function attributeRow(member, table, references) {
  const refers = references?.[member.id];
  const key = !table ? null : member.primaryKeyOrder ? "PK" : member.foreignKey ? "FK" : null;
  return {
    id: member.id,
    kind: "attribute",
    name: member.slot ? member.name : member.name,
    type: member.slot ? `= ${member.type}` : refers ? `\u2192 ${refers}` : shortType(member.type) + (!table && member.multiplicity && member.multiplicity !== "1" ? ` [${member.multiplicity}]` : ""),
    key,
    optional: table ? !!member.nullable : false,
    changeStatus: member.changeStatus,
    description: member.description,
    full: member.slot ? `${member.name} = ${member.type}` : member.type ? `${member.name} : ${member.type}${member.multiplicity ? ` [${member.multiplicity}]` : ""}${refers ? ` \u2192 ${refers}` : ""}` : member.name
  };
}
function methodRow(member) {
  return {
    id: member.id,
    kind: "method",
    name: shortType(member.type || member.name),
    type: "",
    key: null,
    changeStatus: member.changeStatus,
    description: member.description,
    full: member.type || member.name
  };
}
function captionOf(node) {
  return [
    node.packageName,
    node.extends?.length ? `extends ${node.extends.join(", ")}` : null,
    node.subtypes ? `base of ${node.subtypes}` : null,
    node.referencedBy ? `referenced by ${node.referencedBy}` : null
  ].filter(Boolean).join(" \xB7 ");
}
function nodeAnatomy(node, options = {}) {
  const table = node.stereotype === "table";
  const label = kindLabel(node);
  const caption = captionOf(node);
  const header = label || caption ? HEADER_WITH_KIND : HEADER;
  const attributes = (node.attributes || []).map(
    (m) => attributeRow(m, table, node.references)
  );
  const methods = node.methods || [];
  let rows = [...attributes];
  if (rows.length > MAX_ROWS) {
    const changed = (r) => r.changeStatus && r.changeStatus !== "unchanged";
    const keep = new Set(
      rows.filter((r) => r.key || changed(r)).map((r) => r.id)
    );
    for (const r of rows) {
      if (keep.size >= MAX_ROWS - 1) break;
      keep.add(r.id);
    }
    const hidden = rows.length - keep.size;
    rows = rows.filter((r) => keep.has(r.id));
    if (hidden > 0)
      rows.push({
        id: `${node.id}:more`,
        kind: "more",
        name: `${hidden} more ${table ? "columns" : "members"}`,
        type: ""
      });
  }
  const methodRows = options.foldMethods ? methods.some((m) => m.changeStatus && m.changeStatus !== "unchanged") ? methods.filter((m) => m.changeStatus && m.changeStatus !== "unchanged").map(methodRow) : [] : methods.map(methodRow);
  const foldedMethods = options.foldMethods ? methods.length - methodRows.length : 0;
  if (foldedMethods > 0)
    methodRows.push({
      id: `${node.id}:operations`,
      kind: "more",
      name: `${foldedMethods} operation${foldedMethods === 1 ? "" : "s"}`,
      type: ""
    });
  const gutter = table ? KEY_GUTTER : 0;
  const rowWidth = (r) => r.kind === "more" ? textWidth(r.name, ROW_SIZE - 1) + PAD_X * 2 + gutter : textWidth(r.name, ROW_SIZE) + (r.type ? TYPE_GAP + textWidth(r.type, ROW_SIZE) : 0) + PAD_X * 2 + gutter;
  const natural = Math.max(
    MIN_WIDTH,
    textWidth(node.name, NAME_SIZE, true) + PAD_X * 2 + 8,
    caption ? textWidth(`${label ? `\xAB${label}\xBB  ` : ""}${caption}`, KIND_SIZE) + PAD_X * 2 : 0,
    ...[...rows, ...methodRows].map(rowWidth)
  );
  const width = options.width ?? Math.min(MAX_WIDTH, Math.ceil(natural));
  const sections = [rows, methodRows].filter((s) => s.length);
  const bodyRows = rows.length + methodRows.length;
  const height = bodyRows ? header + bodyRows * ROW + sections.length * BODY_PAD * 2 : header;
  const inner = width - PAD_X * 2 - gutter;
  const fit = (r) => {
    if (r.kind === "more" || !r.type)
      return { ...r, nameText: fitText(r.name, inner, ROW_SIZE) };
    const typeWidth = textWidth(r.type, ROW_SIZE);
    const nameWidth = textWidth(r.name, ROW_SIZE);
    if (nameWidth + TYPE_GAP + typeWidth <= inner)
      return { ...r, nameText: r.name, typeText: r.type };
    const typeRoom = Math.max(inner / 3, inner - nameWidth - TYPE_GAP);
    const typeText = fitText(r.type, typeRoom, ROW_SIZE);
    const nameRoom = inner - TYPE_GAP - textWidth(typeText, ROW_SIZE);
    return {
      ...r,
      nameText: fitText(r.name, nameRoom, ROW_SIZE),
      typeText
    };
  };
  return {
    kind: kindOf(node),
    label,
    header,
    width,
    height,
    gutter,
    nameText: fitText(node.name, width - PAD_X * 2, NAME_SIZE, true),
    packageText: caption ? fitText(
      caption,
      width - PAD_X * 2 - (label ? textWidth(`\xAB${label}\xBB  `, KIND_SIZE) : 0),
      KIND_SIZE
    ) : "",
    sections: sections.map((s) => s.map(fit))
  };
}
function farLabel(name, width, height) {
  const room = width - PAD_X * 2;
  const breaks = [];
  for (let i = 1; i < name.length; i++) {
    const a = name[i - 1], b = name[i];
    if (a === "_" || a === "." || a === " " || a === "-") breaks.push(i);
    else if (a >= "a" && a <= "z" && b >= "A" && b <= "Z") breaks.push(i);
  }
  for (const scale of [3, 2.6, 2.2, 1.9, 1.6, 1.35, 1.15, 1]) {
    const size = NAME_SIZE * scale;
    if (size * 1.25 > height - 6) continue;
    if (textWidth(name, size, true) <= room) return { size, lines: [name] };
    if (size * 2.5 > height - 6) continue;
    let best = null;
    for (const at of breaks) {
      const lines = [name.slice(0, at), name.slice(at)];
      const widest = Math.max(...lines.map((l) => textWidth(l, size, true)));
      if (widest <= room && (!best || widest < best.widest))
        best = { widest, lines };
    }
    if (best) return { size, lines: best.lines };
  }
  return { size: NAME_SIZE, lines: [fitText(name, room, NAME_SIZE, true)] };
}
function rowOffset(node, memberId) {
  if (!memberId) return null;
  const box = nodeAnatomy(node, {
    foldMethods: node.foldMethods,
    width: node.width
  });
  let y = box.header;
  for (const rows of box.sections) {
    const i = rows.findIndex((r) => r.id === memberId);
    if (i >= 0) return y + BODY_PAD + i * ROW + ROW / 2;
    y += BODY_PAD * 2 + rows.length * ROW;
  }
  return null;
}

// src/canvas/UMLNode.jsx
import { jsx, jsxs } from "react/jsx-runtime";
var CHANGE_COLORS = {
  added: "var(--change-added,#1a7f37)",
  modified: "var(--change-modified,#9a6700)",
  removed: "var(--change-removed,#cf222e)"
};
var CHANGE_TAGS = { added: "New", modified: "Changed", removed: "Removed" };
var MEMBER_GLYPHS = { added: "+", modified: "~", removed: "\u2212" };
var isChanged = (status) => !!CHANGE_COLORS[status];
var KIND_FILL = {
  class: "var(--kind-class,#e3efe6)",
  abstract: "var(--kind-abstract,#eef0e4)",
  interface: "var(--kind-interface,#ece4f2)",
  enum: "var(--kind-enum,#f6eccd)",
  table: "var(--kind-table,#dcefee)",
  object: "var(--kind-object,#f4e3e1)"
};
var Tooltip = ({ text }) => text ? /* @__PURE__ */ jsx("title", { children: text }) : null;
function Row({ row, y, width, gutter }) {
  const status = isChanged(row.changeStatus) ? row.changeStatus : null;
  const color = status ? CHANGE_COLORS[status] : void 0;
  const baseline = y + 13;
  const shortened = row.nameText !== row.name || row.type && row.typeText !== row.type;
  const tip = [shortened && row.full, row.description].filter(Boolean).join("\n");
  if (row.kind === "more")
    return /* @__PURE__ */ jsx(
      "text",
      {
        className: "row-more",
        x: PAD_X + gutter,
        y: baseline,
        fontSize: ROW_SIZE - 1,
        fontStyle: "italic",
        fill: "var(--diagram-muted,#59636e)",
        children: row.nameText
      }
    );
  return /* @__PURE__ */ jsxs(
    "g",
    {
      className: `row${row.key ? ` row-key row-${row.key.toLowerCase()}` : ""}`,
      "data-change": status || void 0,
      children: [
        /* @__PURE__ */ jsx(Tooltip, { text: tip }),
        status && /* @__PURE__ */ jsx(
          "text",
          {
            x: 4,
            y: baseline,
            fontSize: ROW_SIZE,
            fontWeight: "700",
            fill: color,
            children: MEMBER_GLYPHS[status]
          }
        ),
        row.key && /* @__PURE__ */ jsx(
          "text",
          {
            className: "row-key-mark",
            x: PAD_X - 1,
            y: baseline - 1,
            fontSize: "8.5",
            fontWeight: "700",
            letterSpacing: "0.04em",
            fill: color || "var(--diagram-key,#9a6700)",
            children: row.key
          }
        ),
        /* @__PURE__ */ jsx(
          "text",
          {
            className: "row-name",
            x: PAD_X + gutter,
            y: baseline,
            fill: color || "var(--text,#1f2328)",
            fontWeight: row.key === "PK" ? "600" : void 0,
            textDecoration: status === "removed" ? "line-through" : void 0,
            children: row.nameText
          }
        ),
        row.typeText && /* @__PURE__ */ jsx(
          "text",
          {
            className: "row-type",
            x: width - PAD_X,
            y: baseline,
            textAnchor: "end",
            fill: color || "var(--diagram-attribute,#59636e)",
            fillOpacity: row.optional ? 0.72 : void 0,
            children: row.typeText
          }
        )
      ]
    }
  );
}
function UMLNode({ node, focus, selected, handlers, idPrefix = "" }) {
  const target = { kind: "node", id: node.id };
  const box = nodeAnatomy(node, {
    foldMethods: node.foldMethods,
    width: node.width
  });
  const change = isChanged(node.changeStatus) ? node.changeStatus : null;
  const tag = change && CHANGE_TAGS[change];
  const tagWidth = tag ? tag.length * 6.2 + 14 : 0;
  const headerFill = KIND_FILL[box.kind] || KIND_FILL.class;
  const header = Math.min(box.header, node.height);
  const radius = 6;
  const far = farLabel(node.name, node.width, node.height);
  let y = header;
  return /* @__PURE__ */ jsxs(
    "g",
    {
      id: `${idPrefix}node-${node.id}`,
      className: `${elementClass("node", node.id, focus, selected)}${change ? " changed" : ""}`,
      "data-name": node.name,
      "data-node-id": node.id,
      "data-kind": box.kind,
      "data-element-kind": "node",
      "data-element-id": node.id,
      "data-change": node.changeStatus,
      "aria-label": tag ? `${node.name}, ${tag.toLowerCase()}` : node.name,
      "aria-pressed": handlers ? sameTarget(target, selected) : void 0,
      transform: `translate(${node.x} ${node.y})`,
      ...interactionProps(target, handlers),
      children: [
        /* @__PURE__ */ jsx(Tooltip, { text: node.description }),
        change && /* @__PURE__ */ jsx(
          "rect",
          {
            className: "node-ring",
            x: "-5",
            y: "-5",
            width: node.width + 10,
            height: node.height + 10,
            rx: radius + 4,
            fill: "none",
            stroke: "transparent",
            strokeWidth: "2.5",
            vectorEffect: "non-scaling-stroke"
          }
        ),
        /* @__PURE__ */ jsx(
          "rect",
          {
            className: "node-box",
            width: node.width,
            height: node.height,
            rx: radius,
            fill: "var(--surface,#ffffff)"
          }
        ),
        /* @__PURE__ */ jsx(
          "path",
          {
            className: "node-header",
            d: header >= node.height ? `M0 ${radius} a${radius} ${radius} 0 0 1 ${radius} -${radius} H${node.width - radius} a${radius} ${radius} 0 0 1 ${radius} ${radius} V${node.height - radius} a${radius} ${radius} 0 0 1 -${radius} ${radius} H${radius} a${radius} ${radius} 0 0 1 -${radius} -${radius} Z` : `M0 ${header} V${radius} a${radius} ${radius} 0 0 1 ${radius} -${radius} H${node.width - radius} a${radius} ${radius} 0 0 1 ${radius} ${radius} V${header} Z`,
            fill: headerFill
          }
        ),
        /* @__PURE__ */ jsx(
          "rect",
          {
            className: "node-outline",
            width: node.width,
            height: node.height,
            rx: radius,
            fill: "none",
            stroke: change ? CHANGE_COLORS[change] : "var(--diagram-border,#818b98)",
            strokeWidth: change ? "2.25" : "1",
            strokeDasharray: change === "removed" ? "6 4" : void 0,
            vectorEffect: "non-scaling-stroke"
          }
        ),
        /* @__PURE__ */ jsxs("g", { className: "node-near", children: [
          (box.label || box.packageText) && /* @__PURE__ */ jsxs(
            "text",
            {
              className: "node-kind",
              x: node.width / 2,
              y: 16,
              textAnchor: "middle",
              fontSize: KIND_SIZE,
              fill: "var(--diagram-muted,#59636e)",
              children: [
                box.label && `\xAB${box.label}\xBB`,
                box.label && box.packageText && "\u2002",
                box.packageText && /* @__PURE__ */ jsx("tspan", { className: "node-package", fillOpacity: "0.8", children: box.packageText })
              ]
            }
          ),
          /* @__PURE__ */ jsx(
            "text",
            {
              className: "node-name",
              x: node.width / 2,
              y: header - 11,
              textAnchor: "middle",
              fill: "var(--text,#1f2328)",
              fontSize: NAME_SIZE,
              fontWeight: "600",
              fontStyle: node.isAbstract ? "italic" : void 0,
              textDecoration: change === "removed" ? "line-through" : void 0,
              children: box.nameText
            }
          ),
          box.sections.map((rows, s) => {
            const top = y;
            y += BODY_PAD * 2 + rows.length * ROW;
            return /* @__PURE__ */ jsxs(
              "g",
              {
                className: s ? "methods" : "attributes",
                fontSize: ROW_SIZE,
                children: [
                  s > 0 && /* @__PURE__ */ jsx(
                    "path",
                    {
                      d: `M0 ${top} H${node.width}`,
                      stroke: "var(--diagram-divider,#d1d9e0)"
                    }
                  ),
                  rows.map((row, i) => /* @__PURE__ */ jsx(
                    Row,
                    {
                      row,
                      y: top + BODY_PAD + i * ROW,
                      width: node.width,
                      gutter: box.gutter
                    },
                    row.id || i
                  ))
                ]
              },
              s
            );
          })
        ] }),
        /* @__PURE__ */ jsx(
          "text",
          {
            className: "node-far",
            display: "none",
            x: node.width / 2,
            y: node.height / 2 - (far.lines.length - 1) * far.size * 1.15 / 2 + far.size * 0.36,
            textAnchor: "middle",
            fill: "var(--text,#1f2328)",
            fontSize: far.size,
            fontWeight: "600",
            fontStyle: node.isAbstract ? "italic" : void 0,
            children: far.lines.map((line, i) => /* @__PURE__ */ jsx("tspan", { x: node.width / 2, dy: i ? far.size * 1.15 : 0, children: line }, i))
          }
        ),
        tag && /* @__PURE__ */ jsxs(
          "g",
          {
            className: "change-tag",
            transform: `translate(${node.width - tagWidth - 8} -9)`,
            children: [
              /* @__PURE__ */ jsx(
                "rect",
                {
                  width: tagWidth,
                  height: "18",
                  rx: "9",
                  fill: "var(--canvas,#ffffff)"
                }
              ),
              /* @__PURE__ */ jsx(
                "rect",
                {
                  width: tagWidth,
                  height: "18",
                  rx: "9",
                  fill: CHANGE_COLORS[change],
                  fillOpacity: "0.18",
                  stroke: CHANGE_COLORS[change],
                  strokeOpacity: "0.5",
                  vectorEffect: "non-scaling-stroke"
                }
              ),
              /* @__PURE__ */ jsx(
                "text",
                {
                  x: tagWidth / 2,
                  y: "12.5",
                  textAnchor: "middle",
                  fill: CHANGE_COLORS[change],
                  fontSize: "10.5",
                  fontWeight: "600",
                  children: tag
                }
              )
            ]
          }
        )
      ]
    }
  );
}

// src/model/multiplicity.js
var knownMultiplicity = (value) => typeof value === "string" && value.trim() !== "" && value.trim() !== "?";

// src/review/changes.js
var CHANGE_LABELS = {
  added: "New",
  modified: "Changed",
  removed: "Removed"
};
var CHANGE_STATUSES = ["added", "modified", "removed"];
var GLYPHS = { added: "+", modified: "~", removed: "\u2212" };
var changeGlyph = (status) => GLYPHS[status] || "";
var MAX_TOKENS = 4;
var MAX_VALUE = 160;
var MAX_INLINE = 40;
var GENERIC_RELATION_NAMES = /* @__PURE__ */ new Set(["declared type use", "association"]);
function informativeName(edge) {
  const name = typeof edge?.name === "string" ? edge.name.trim() : "";
  return name && !GENERIC_RELATION_NAMES.has(name.toLowerCase()) ? name : "";
}
var edgeEnds = (edge) => "specificId" in edge ? [edge.specificId, edge.generalId] : [edge.sourceId, edge.targetId];
function nameIndex(...models) {
  const names = /* @__PURE__ */ new Map();
  const put = (id, name) => {
    if (id && !names.has(id)) names.set(id, name);
  };
  const present = models.filter(Boolean);
  for (const model of present)
    for (const c of model.classes || []) {
      put(c.id, c.name);
      for (const m of [...c.attributes || [], ...c.methods || []])
        put(m.id, `${c.name}.${m.name}`);
    }
  for (const model of present) {
    for (const e of model.relations || []) {
      const [source, target] = edgeEnds(e).map((id) => names.get(id));
      put(
        e.originalId || e.id,
        informativeName(e) || `${source ?? "?"} \u2192 ${target ?? "?"}`
      );
    }
    for (const g of model.generalizations || []) {
      const [specific, general] = edgeEnds(g).map((id) => names.get(id));
      put(
        g.originalId || g.id,
        `${specific ?? "?"} ${g.realization ? "implements" : "inherits"} ${general ?? "?"}`
      );
    }
    for (const p of model.partitions || []) if (p.name) put(p.id, p.name);
  }
  return names;
}
var textOf = (value) => typeof value === "string" ? value : null;
var isForeignKey = (item) => Array.isArray(item?.columns) && typeof item.target === "string";
var isPart = (item) => !!item && typeof item === "object" && !Array.isArray(item) && typeof item.$element !== "string" && (isForeignKey(item) || typeof item.name === "string" && !!item.name);
var referencedColumns = (columns) => {
  const known = knownColumns(columns);
  return known.length ? `(${known.join(", ")})` : "";
};
var foreignKeyText = (key) => `${key.columns.join(", ")} \u2192 ${key.target}${referencedColumns(key.targetColumns)}`;
function partName(item) {
  return isForeignKey(item) ? foreignKeyText(item) : item.name;
}
function describePart(item) {
  if (isForeignKey(item))
    return [
      foreignKeyText(item),
      item.onDelete && `on delete ${String(item.onDelete).toLowerCase()}`,
      item.onUpdate && `on update ${String(item.onUpdate).toLowerCase()}`
    ].filter(Boolean).join(", ");
  const statement = typeof item.definition === "string" ? item.definition : typeof item.sql === "string" ? item.sql : "";
  const plain = Array.isArray(item.columns) && item.columns.length > 0 && item.columns.every((c) => typeof c === "string") && !item.partial && !item.predicate && !item.expressions && !CHECKS.has(item.type);
  if (!plain && statement) return statement;
  const columns = Array.isArray(item.columns) ? `(${item.columns.filter(Boolean).join(", ")})` : "";
  const flags = ["unique", "partial"].filter((flag) => item[flag] === true);
  return [columns, ...flags].filter(Boolean).join(", ") || item.name;
}
var CHECKS = /* @__PURE__ */ new Set(["c", "x", "f", "t"]);
var knownColumns = (columns) => Array.isArray(columns) && columns.some((c) => c != null) ? columns : [];
var comparable = (item) => {
  if (!isForeignKey(item)) return item;
  const { targetColumns, ...rest } = item;
  return { ...rest, targetColumns: knownColumns(targetColumns) };
};
var partKey = (item) => isPart(item) ? isForeignKey(item) ? `key:${JSON.stringify([item.columns, item.target, knownColumns(item.targetColumns)])}` : `name:${item.name}` : JSON.stringify(item);
function itemChanges(note) {
  const before = note.before?.present ? note.before.value : [];
  const after = note.after?.present ? note.after.value : [];
  if (!Array.isArray(before) || !Array.isArray(after)) return null;
  const was = new Map(before.map((item) => [partKey(item), item]));
  const now = new Map(after.map((item) => [partKey(item), item]));
  const out = [];
  for (const [key, item] of now)
    if (!was.has(key)) out.push({ status: "added", after: item });
    else if (JSON.stringify(comparable(was.get(key))) !== JSON.stringify(comparable(item)))
      out.push({ status: "modified", before: was.get(key), after: item });
  for (const [key, item] of was)
    if (!now.has(key)) out.push({ status: "removed", before: item });
  return out;
}
function readable(value, names = /* @__PURE__ */ new Map()) {
  if (typeof value === "string") return names.get(value) ?? value;
  if (value === void 0 || value === null) return "none";
  if (typeof value === "object" && typeof value.$element === "string")
    return names.get(value.$element) || value.$element;
  if (Array.isArray(value))
    return value.length ? value.map((item) => readable(item, names)).join(", ") : "none";
  if (typeof value === "object") {
    if (isPart(value)) return describePart(value);
  }
  const text = JSON.stringify(
    value,
    (key, v) => v && typeof v === "object" && typeof v.$element === "string" ? names.get(v.$element) || v.$element : typeof v === "string" ? names.get(v) ?? v : v
  );
  return text === void 0 ? String(value) : text;
}
var shorten = (text, limit = MAX_VALUE) => text.length > limit ? `${text.slice(0, limit - 1)}\u2026` : text;
var CONTAINER_KEYS = /* @__PURE__ */ new Set(["contents", "properties", "literals"]);
var MEMBER_LISTS = /* @__PURE__ */ new Set([
  "attributes",
  "methods",
  "properties",
  "literals",
  "contents"
]);
var isElementList = (cell) => !cell.present || Array.isArray(cell.value) && cell.value.every(
  (v) => v && typeof v === "object" && typeof v.$element === "string"
);
var isIdentityList = (cell) => !cell.present || Array.isArray(cell.value) && cell.value.every((v) => typeof v === "string");
var meaningfulProperties = (change) => (change?.properties || []).filter(
  (p) => !(isElementList(p.before) && isElementList(p.after)) && !(CONTAINER_KEYS.has(p.key) && isIdentityList(p.before) && isIdentityList(p.after))
);
var listItems = (cell) => cell?.present && Array.isArray(cell.value) ? cell.value.map((v) => typeof v === "string" ? v : v?.$element).filter((v) => typeof v === "string") : [];
function listDelta(p) {
  const before = listItems(p.before), after = listItems(p.after);
  return {
    joined: after.filter((id) => !before.includes(id)),
    left: before.filter((id) => !after.includes(id))
  };
}
function listChanges(change) {
  const cell = (data2, key) => data2 && key in data2 ? { present: true, value: data2[key] } : void 0;
  if (change.kind === "modified")
    return (change.properties || []).filter((p) => MEMBER_LISTS.has(p.key)).map((p) => ({ key: p.key, ...listDelta(p) }));
  const data = change.kind === "added" ? change.after : change.before;
  return [...MEMBER_LISTS].map((key) => ({ key, items: listItems(cell(data, key)) })).filter(({ items }) => items.length).map(({ key, items }) => ({
    key,
    joined: change.kind === "added" ? items : [],
    left: change.kind === "removed" ? items : []
  }));
}
function movesOf(changes) {
  const createdOrDeleted = new Set(
    changes.filter((c) => c.kind !== "modified").map((c) => c.elementId)
  );
  const moves = /* @__PURE__ */ new Map();
  for (const change of changes)
    for (const { joined, left } of listChanges(change)) {
      for (const id of joined)
        if (!createdOrDeleted.has(id))
          moves.set(id, { ...moves.get(id), to: change.elementId });
      for (const id of left)
        if (!createdOrDeleted.has(id))
          moves.set(id, { ...moves.get(id), from: change.elementId });
    }
  return moves;
}
var memberLabel = (member, method) => method ? `${member.name}()` : member.name;
var PLAIN_KINDS = /* @__PURE__ */ new Set(["dependency", "foreign key"]);
function edgeTag(edge) {
  if ("specificId" in edge) return edge.realization ? "implements" : "inherits";
  if (PLAIN_KINDS.has(edge.stereotype)) return "";
  return edge.stereotype || "";
}
function index(model) {
  const classes = new Map(model.classes.map((c) => [c.id, c]));
  const members = /* @__PURE__ */ new Map();
  for (const c of model.classes) {
    for (const member of c.attributes || [])
      members.set(member.id, { owner: c, member, method: false });
    for (const member of c.methods || [])
      members.set(member.id, { owner: c, member, method: true });
  }
  const edges = /* @__PURE__ */ new Map();
  for (const edge of [...model.relations, ...model.generalizations]) {
    const id = edge.originalId || edge.id;
    if (!edges.has(id) || edge.changeStatus !== "removed") edges.set(id, edge);
  }
  return { classes, members, edges };
}
function drawn(views) {
  if (!views) return null;
  const nodes = /* @__PURE__ */ new Set(), edges = /* @__PURE__ */ new Set();
  for (const view of views)
    for (const diagram of [view.diagram]) {
      for (const node of diagram.nodes || []) nodes.add(node.id);
      for (const edge of diagram.edges || []) edges.add(edge.id);
      for (const group of diagram.generalizationGroups || [])
        for (const id of group.memberIds || []) edges.add(id);
    }
  return { nodes, edges };
}
function memberFromChange(change, names) {
  const data = change.after || change.before || {};
  const type = typeof data.type === "string" ? data.type : void 0;
  const method = typeof type === "string" && (/^[^:]*\(/.test(type) || /:method%3A/.test(change.elementId || ""));
  return {
    name: textOf(data.name) ?? readable(change.name, names),
    type,
    method
  };
}
var modelLevelType = (change) => change.elementId ? null : "model";
function listTokens(note, names, prefix = "") {
  const changes = itemChanges(note);
  if (!changes?.length) return null;
  const order = { modified: 0, added: 1, removed: 2 };
  return changes.sort((a, b) => order[a.status] - order[b.status]).map(({ status, before, after }) => {
    const item = after ?? before;
    const text = isPart(item) ? partName(item) : readable(item, names);
    return {
      status,
      text: shorten(prefix ? `${prefix} ${text}` : text, 60)
    };
  });
}
function rollupChanges(comparison, model, views) {
  if (!comparison?.changes || !model) return null;
  const { classes, members, edges } = index(model);
  const names = nameIndex(model, comparison.baseline?.model);
  const canvas = drawn(views);
  const profile = model.document?.profile;
  const changes = comparison.changes.changes || [];
  const recorded = new Map(
    changes.filter((c) => c.elementId).map((c) => [c.elementId, c])
  );
  const moves = movesOf(changes);
  const rows = /* @__PURE__ */ new Map();
  const row = (key, make) => {
    if (!rows.has(key)) rows.set(key, { key, changes: [], ...make() });
    return rows.get(key);
  };
  const nodeRow = (c, status) => row(`node:${c.id}`, () => ({
    status: status || c.changeStatus || "modified",
    kind: "node",
    target: !canvas || canvas.nodes.has(c.id) ? { kind: "node", id: c.id } : null,
    id: c.id,
    name: c.name,
    tag: c.stereotype || c.kind || "",
    members: [],
    notes: []
  }));
  const edgeRow = (edge, status) => {
    const [source, target] = edgeEnds(edge).map((id) => classes.get(id));
    return row(`edge:${edge.originalId || edge.id}`, () => ({
      status: status || edge.changeStatus || "modified",
      kind: "edge",
      target: !canvas || canvas.edges.has(edge.id) ? { kind: "edge", id: edge.id } : null,
      id: edge.originalId || edge.id,
      name: `${source?.name ?? "?"} \u2192 ${target?.name ?? "?"}`,
      sourceName: source?.name,
      targetName: target?.name,
      tag: edgeTag(edge),
      label: informativeName(edge),
      // A type-use dependency says which of the source's members use the target.
      via: edge.stereotype === "dependency" && !informativeName(edge) ? dependencyMembers(source, target).map(
        ({ member, method }) => memberLabel(member, method)
      ) : [],
      members: [],
      notes: []
    }));
  };
  const modelRow = () => row("model", () => ({
    status: "model",
    kind: "model",
    target: null,
    id: model.id,
    name: "Model",
    tag: "",
    members: [],
    notes: []
  }));
  const note = (p, key = p.key) => ({
    key,
    property: p.key,
    before: p.before,
    after: p.after
  });
  const scoped = (cell) => !cell.present || Array.isArray(cell.value) && cell.value.every((item) => Array.isArray(item) && classes.has(item[0]));
  const fromModel = (p) => !(profile === "database" && p.key === "constraints" && scoped(p.before) && scoped(p.after));
  const memberIn = (classId, id) => {
    const c = classes.get(classId);
    const attribute = (c?.attributes || []).find((m) => m.id === id);
    if (attribute) return { member: attribute, method: false };
    const method = (c?.methods || []).find((m) => m.id === id);
    return method ? { member: method, method: true } : null;
  };
  const currentOwner = (id) => model.classes.find(
    (c) => [...c.attributes || [], ...c.methods || []].some(
      (m) => m.id === id && m.changeStatus !== "removed"
    )
  )?.id;
  const placeName = (id) => names.get(id) ?? textOf(recorded.get(id)?.after?.name) ?? textOf(recorded.get(id)?.before?.name) ?? id;
  const movedMember = (classId, id, status, other) => {
    const found = memberIn(classId, id);
    const member = found ? {
      name: found.member.name,
      type: found.member.type,
      method: found.method
    } : recorded.has(id) ? memberFromChange(recorded.get(id), names) : { name: names.get(id) ?? id, method: false };
    return {
      id,
      status,
      label: memberLabel(member, member.method),
      member,
      ...other ? { moved: { [status === "added" ? "from" : "to"]: placeName(other) } } : {}
    };
  };
  for (const change of changes) {
    const id = change.elementId;
    const properties = meaningfulProperties(change);
    if (modelLevelType(change)) {
      const notes = properties.filter(fromModel).map((p) => note(p));
      if (!notes.length) continue;
      const entry2 = modelRow();
      entry2.changes.push(change);
      entry2.notes.push(...notes);
      continue;
    }
    if (classes.has(id)) {
      const entry2 = nodeRow(classes.get(id), change.kind);
      entry2.status = change.kind;
      entry2.changes.push(change);
      for (const p of properties) entry2.notes.push(note(p));
      for (const { joined, left } of listChanges(change)) {
        for (const item of joined)
          if (moves.has(item))
            entry2.members.push(
              movedMember(id, item, "added", moves.get(item).from)
            );
        for (const item of left)
          if (moves.has(item))
            entry2.members.push(
              movedMember(
                id,
                item,
                "removed",
                moves.get(item).to ?? currentOwner(item)
              )
            );
      }
      continue;
    }
    if (edges.has(id)) {
      const entry2 = edgeRow(edges.get(id), change.kind);
      entry2.status = change.kind;
      entry2.changes.push(change);
      for (const p of properties) entry2.notes.push(note(p));
      continue;
    }
    if (moves.has(id)) {
      const to = moves.get(id).to ?? currentOwner(id);
      if (to && classes.has(to))
        nodeRow(classes.get(to), "modified").changes.push(change);
      continue;
    }
    const known = members.get(id);
    const owner = known ? known.owner.id : change.ownerId;
    if (owner && classes.has(owner)) {
      const entry2 = nodeRow(classes.get(owner), "modified");
      entry2.changes.push(change);
      const member = known ? {
        name: known.member.name,
        type: known.member.type,
        method: known.method
      } : memberFromChange(change, names);
      entry2.members.push({
        id,
        status: change.kind,
        label: memberLabel(member, member.method),
        member
      });
      continue;
    }
    if (!properties.length && change.kind === "modified") continue;
    const type = (change.after || change.before || {}).type;
    const entry = row(`other:${id}`, () => ({
      status: change.kind,
      kind: "other",
      target: null,
      id,
      name: names.get(id) || readable(change.name, names),
      tag: type === "GeneralizationSet" ? "generalization set" : typeof type === "string" ? type.toLowerCase() : "element",
      members: [],
      notes: []
    }));
    entry.changes.push(change);
    for (const p of properties) entry.notes.push(note(p));
  }
  const all = [...rows.values()];
  for (const entry of all) {
    if (entry.kind === "node" && entry.status === "modified") {
      const c = classes.get(entry.id);
      const order = [...c?.attributes || [], ...c?.methods || []].map(
        (m) => m.id
      );
      const at = (id) => {
        const i = order.indexOf(id);
        return i < 0 ? order.length : i;
      };
      entry.members.sort((x, y) => at(x.id) - at(y.id));
    }
    if (entry.kind === "node" && entry.status !== "modified") {
      const c = classes.get(entry.id);
      entry.members = [
        ...(c?.attributes || []).map((m) => ({ member: m, method: false })),
        ...(c?.methods || []).map((m) => ({ member: m, method: true }))
      ].map(({ member, method }) => {
        const move = moves.get(member.id);
        const other = entry.status === "added" ? move?.from : move?.to ?? (move ? currentOwner(member.id) : void 0);
        return {
          id: member.id,
          status: entry.status,
          label: memberLabel(member, method),
          member: { name: member.name, type: member.type, method },
          ...other ? {
            moved: {
              [entry.status === "added" ? "from" : "to"]: placeName(other)
            }
          } : {}
        };
      });
    }
    entry.summary = summarize(entry, names);
  }
  const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  const groups = CHANGE_STATUSES.map((status) => {
    const of = (kind) => all.filter((r) => r.status === status && r.kind === kind).sort(byName);
    return {
      status,
      label: CHANGE_LABELS[status],
      elements: [...of("node"), ...of("other")],
      relations: of("edge")
    };
  });
  groups.push({
    status: "model",
    label: "Model",
    elements: all.filter((r) => r.kind === "model"),
    relations: []
  });
  const listed = groups.filter((g) => g.elements.length || g.relations.length);
  const ordered = listed.flatMap((g) => [...g.elements, ...g.relations]);
  const conflicts = comparison.conflicts || [];
  return {
    groups: listed,
    rows: ordered,
    // What Previous and Next step through: the changes the canvas can show.
    navigable: ordered.filter((r) => r.target),
    conflicts,
    total: ordered.length,
    // What the band's summary counts: every listed change, and conflicts.
    count: ordered.length + conflicts.length,
    names
  };
}
var rollups = /* @__PURE__ */ new WeakMap();
function cachedRollup(comparison, model, views) {
  const cached = rollups.get(comparison);
  if (cached && cached.model === model && cached.views === views)
    return cached.rollup;
  const rollup = rollupChanges(comparison, model, views);
  rollups.set(comparison, { model, views, rollup });
  return rollup;
}
function changeCount(payload) {
  const comparison = payload?.comparison;
  if (!comparison?.changes) return null;
  const view = comparison.changeView || payload;
  return cachedRollup(comparison, view.model, view.views)?.count ?? 0;
}
var SINGULAR = {
  foreignKeys: "foreign key",
  keys: "key",
  indexes: "index",
  constraints: "constraint",
  triggers: "trigger",
  modifiers: "modifier"
};
function noteTokens(n, names, lists = true) {
  if (lists && n.property !== "moved") {
    const tokens = listTokens(n, names, SINGULAR[n.property] ?? n.property);
    if (tokens?.length) return tokens;
  }
  const before = cellText(n.before, names, n.property), after = cellText(n.after, names, n.property);
  if (before.length > MAX_INLINE || after.length > MAX_INLINE || /\n/.test(before + after))
    return [{ status: "modified", text: `${n.key} changed` }];
  return [{ status: "modified", text: `${n.key}: ${before} \u2192 ${after}` }];
}
function summarize(entry, names) {
  const note = entry.target || !["node", "edge"].includes(entry.kind) ? null : "Not drawn in any view";
  if (entry.kind === "edge") {
    const notes = entry.notes.flatMap(
      (n) => noteTokens(n, names, false).map((t) => t.text)
    );
    const via = entry.via.length ? `via ${entry.via.slice(0, MAX_TOKENS - 1).join(", ")}` : "";
    return {
      text: [entry.label || via, ...notes].filter(Boolean).join(" \xB7 "),
      tokens: [],
      more: Math.max(0, entry.via.length - (MAX_TOKENS - 1)),
      note
    };
  }
  if (entry.kind === "model") {
    const tokens = entry.notes.flatMap(
      (n) => n.property === "presence" ? [{ status: n.status, text: n.key }] : n.property === "constraints" && listTokens(n, names) || noteTokens(n, names)
    );
    return {
      text: "",
      tokens: tokens.slice(0, MAX_TOKENS),
      more: Math.max(0, tokens.length - MAX_TOKENS),
      note
    };
  }
  const members = entry.members;
  if (entry.status === "modified") {
    const tokens = members.map((m) => ({ status: m.status, text: m.label }));
    const notes = entry.notes.flatMap((n) => noteTokens(n, names));
    const all = [...notes, ...tokens];
    return {
      text: "",
      tokens: all.slice(0, MAX_TOKENS),
      more: Math.max(0, all.length - MAX_TOKENS),
      note
    };
  }
  const own = members.filter((m) => !m.moved);
  return {
    text: own.slice(0, MAX_TOKENS - 1).map((m) => m.label).join(", "),
    tokens: [],
    more: Math.max(0, own.length - (MAX_TOKENS - 1)),
    note
  };
}
var TEXT_KEYS = /* @__PURE__ */ new Set(["name", "description", "documentation", "moved"]);
var cellText = (cell, names, key) => cell?.present ? readable(cell.value, TEXT_KEYS.has(key) ? void 0 : names) : "none";
function rowFor(rollup, target, model) {
  if (!rollup || !target) return null;
  if (target.kind === "node")
    return rollup.rows.find((r) => r.kind === "node" && r.id === target.id);
  const edge = [...model?.relations || [], ...model?.generalizations || []].filter(Boolean).find((e) => e.id === target.id);
  const id = edge?.originalId || target.id;
  return rollup.rows.find((r) => r.kind === "edge" && r.id === id) || null;
}
function dependencyMembers(source, target) {
  if (!source || !target?.name) return [];
  const pattern = new RegExp(
    `(^|[^\\w$])${target.name.replace(/[$.*+?^(){}[\]|\\]/g, "\\$&")}([^\\w$]|$)`
  );
  return [
    ...(source.attributes || []).map((m) => ({ member: m, method: false })),
    ...(source.methods || []).map((m) => ({ member: m, method: true }))
  ].filter(
    ({ member }) => typeof member.type === "string" && pattern.test(member.type)
  );
}

// src/canvas/UMLRelation.jsx
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function relationName(edge) {
  if (edge.type === "generalization")
    return `${edge.sourceName} ${edge.realization ? "implements" : "inherits"} ${edge.targetName}`;
  const own = informativeName(edge);
  if (!own && edge.stereotype === "dependency")
    return `${edge.sourceName} uses ${edge.targetName}`;
  const end = (name, count) => knownMultiplicity(count) ? `${name} (${count})` : name;
  return `${own || edge.stereotype || "Association"}: ${end(edge.sourceName, edge.sourceMultiplicity)}, ${end(edge.targetName, edge.targetMultiplicity)}`;
}
var MARK_GAP = 9;
var MARK_END = 18;
var MARK_PLACES = [0.5, 0.35, 0.65, 0.2, 0.8];
function changeMarkPoint(paths, labels = []) {
  const segments = [];
  for (const d of paths) {
    const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    for (let i = 2; i + 1 < n.length; i += 2)
      segments.push({
        from: [n[i - 2], n[i - 1]],
        to: [n[i], n[i + 1]],
        length: Math.abs(n[i] - n[i - 2]) + Math.abs(n[i + 1] - n[i - 1]),
        before: i === 2 ? MARK_END : MARK_GAP,
        after: i + 2 >= n.length ? MARK_END : MARK_GAP
      });
  }
  const free = ({ x, y }) => !labels.some(
    (l) => x > l.x - MARK_GAP && x < l.x + l.width + MARK_GAP && y > l.y - MARK_GAP && y < l.y + l.height + MARK_GAP
  );
  for (const { from, to, length, before, after } of segments.sort(
    (a, b) => b.length - a.length
  ))
    for (const place of MARK_PLACES) {
      if (place * length < before || (1 - place) * length < after) continue;
      const point = {
        x: from[0] + (to[0] - from[0]) * place,
        y: from[1] + (to[1] - from[1]) * place
      };
      if (free(point)) return point;
    }
  return null;
}
var pointsOf = (d) => [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [
  Number(m[1]),
  Number(m[2])
]);
function crowEnd(count) {
  const [min, max] = String(count || "").split("..").concat(String(count || "").includes("..") ? [] : [count]);
  const many = max === "*" || Number(max) > 1;
  const optional = min === "0";
  return { many, optional };
}
function CrowFoot({ at, toward, count, stroke }) {
  if (!count) return null;
  const [x, y] = at;
  const len = Math.hypot(toward[0] - x, toward[1] - y) || 1;
  const dx = (toward[0] - x) / len, dy = (toward[1] - y) / len;
  const px = -dy, py = dx;
  const p = (along, across) => `${(x + dx * along + px * across).toFixed(1)} ${(y + dy * along + py * across).toFixed(1)}`;
  const { many, optional } = crowEnd(count);
  const parts = [];
  if (many)
    parts.push(
      `M${p(0, -7)} L${p(12, 0)} L${p(0, 7)} M${p(0, 0)} L${p(12, 0)}`
    );
  else parts.push(`M${p(7, -6)} L${p(7, 6)}`);
  if (!optional) parts.push(`M${p(16, -6)} L${p(16, 6)}`);
  return /* @__PURE__ */ jsxs2("g", { className: "crow-foot", "aria-hidden": "true", children: [
    /* @__PURE__ */ jsx2(
      "path",
      {
        d: parts.join(" "),
        fill: "none",
        stroke,
        strokeWidth: "1.4",
        strokeLinecap: "round"
      }
    ),
    optional && /* @__PURE__ */ jsx2(
      "circle",
      {
        cx: x + dx * 21,
        cy: y + dy * 21,
        r: "4",
        fill: "var(--canvas,#ffffff)",
        stroke,
        strokeWidth: "1.4"
      }
    )
  ] });
}
function CrowFeet({ edge, d, stroke }) {
  const points = pointsOf(d);
  if (points.length < 2) return null;
  return /* @__PURE__ */ jsxs2(Fragment, { children: [
    /* @__PURE__ */ jsx2(
      CrowFoot,
      {
        at: points[0],
        toward: points[1],
        count: edge.sourceMultiplicity,
        stroke
      }
    ),
    /* @__PURE__ */ jsx2(
      CrowFoot,
      {
        at: points.at(-1),
        toward: points.at(-2),
        count: edge.targetMultiplicity,
        stroke
      }
    )
  ] });
}
function ChangeMarkGlyph({ change, at }) {
  return /* @__PURE__ */ jsxs2(
    "g",
    {
      className: "edge-change-mark",
      transform: `translate(${at.x} ${at.y})`,
      "aria-hidden": "true",
      children: [
        /* @__PURE__ */ jsx2("circle", { r: "7.5", fill: CHANGE_COLORS[change] }),
        /* @__PURE__ */ jsx2(
          "text",
          {
            y: "4.5",
            textAnchor: "middle",
            fill: "var(--canvas,#ffffff)",
            fontSize: "13",
            fontWeight: "700",
            children: changeGlyph(change)
          }
        )
      ]
    }
  );
}
function UMLRelation({
  edge,
  focus,
  selected,
  handlers,
  markerId,
  kind = "edge",
  accessibleName,
  jumps
}) {
  const target = { kind, id: edge.id };
  const highlighted = focus?.[kind === "group" ? "groups" : "edges"]?.has(
    edge.id
  );
  const change = isChanged(edge.changeStatus) ? edge.changeStatus : null;
  const markerState = change ? `-${change}` : sameTarget(target, focus?.primary) ? "-primary" : highlighted ? "-active" : "";
  const aggregationMarker = (kind2) => ["SHARED", "COMPOSITE"].includes(kind2) ? `url(#${markerId}-${kind2}${markerState})` : void 0;
  const name = accessibleName || `${relationName(edge)}${change ? `, ${change === "added" ? "new" : change === "removed" ? "removed" : "changed"}` : ""}`;
  const routes = edge.branchPaths || edge.paths;
  const mark = change ? changeMarkPoint(routes, edge.labels) : null;
  return /* @__PURE__ */ jsxs2(
    "g",
    {
      className: `${elementClass(kind, edge.id, focus, selected)} relation-route${edge.type === "generalization" ? " generalization" : ""}${change ? " changed" : ""}`,
      "data-edge": edge.id,
      "data-element-kind": kind,
      "data-element-id": edge.id,
      "data-source": edge.source,
      "data-target": edge.target,
      "data-change": edge.changeStatus,
      "aria-label": name,
      "aria-pressed": handlers ? sameTarget(target, selected) : void 0,
      ...interactionProps(target, handlers),
      children: [
        /* @__PURE__ */ jsx2("title", { children: name }),
        routes.map((d, i) => /* @__PURE__ */ jsxs2("g", { children: [
          change && /* @__PURE__ */ jsx2(
            "path",
            {
              className: "edge-halo",
              d,
              fill: "none",
              stroke: "transparent",
              strokeWidth: "7",
              strokeLinecap: "round",
              strokeLinejoin: "round"
            }
          ),
          /* @__PURE__ */ jsx2(
            "path",
            {
              className: "edge-path",
              d: jumps?.[i] || d,
              fill: "none",
              stroke: change ? CHANGE_COLORS[change] : edge.type === "generalization" ? "var(--diagram-inheritance,#59636e)" : "var(--diagram-edge,#59636e)",
              strokeWidth: change ? "2" : "1.4",
              strokeDasharray: change === "removed" ? "2 4" : edge.realization || edge.stereotype === "dependency" ? "6 4" : void 0,
              markerStart: edge.type === "association" ? aggregationMarker(edge.sourceAggregation) : void 0,
              markerEnd: edge.type === "generalization" && !edge.branchPaths ? `url(#${markerId}${markerState})` : edge.stereotype === "dependency" || edge.navigable ? `url(#${markerId}-DEPENDENCY${markerState})` : aggregationMarker(edge.targetAggregation)
            }
          ),
          edge.stereotype === "foreign key" && /* @__PURE__ */ jsx2(
            CrowFeet,
            {
              edge,
              d,
              stroke: change ? CHANGE_COLORS[change] : "var(--diagram-edge,#59636e)"
            }
          ),
          handlers && /* @__PURE__ */ jsx2(
            "path",
            {
              className: "edge-hit",
              d,
              fill: "none",
              stroke: "transparent",
              strokeWidth: "10",
              vectorEffect: "non-scaling-stroke",
              pointerEvents: "stroke"
            }
          )
        ] }, i)),
        mark && /* @__PURE__ */ jsx2(ChangeMarkGlyph, { change, at: mark })
      ]
    }
  );
}
function MultiplicityLabel({ label }) {
  return /* @__PURE__ */ jsxs2(
    "g",
    {
      className: "multiplicity",
      "data-end": label.kind,
      "data-node-id": label.nodeId,
      children: [
        /* @__PURE__ */ jsx2(
          "rect",
          {
            x: label.width / 2 - (label.text.length * 7 + 6) / 2,
            y: label.height / 2 - 8,
            width: label.text.length * 7 + 6,
            height: "16",
            rx: "3",
            fill: "var(--canvas,#ffffff)"
          }
        ),
        /* @__PURE__ */ jsx2(
          "text",
          {
            x: label.width / 2,
            y: label.height / 2 + 4,
            textAnchor: "middle",
            fill: "var(--diagram-label,#1f2328)",
            fontSize: "12",
            fontWeight: "600",
            children: label.text
          }
        )
      ]
    }
  );
}
function UMLRelationLabels({
  edge,
  focus,
  selected,
  handlers,
  kind = "edge"
}) {
  const target = { kind, id: edge.id };
  if (!edge.labels.length) return null;
  return /* @__PURE__ */ jsx2(
    "g",
    {
      className: `${elementClass(kind, edge.id, focus, selected)} relation-labels`,
      "data-edge": edge.id,
      "data-element-kind": kind,
      "data-element-id": edge.id,
      "data-change": edge.changeStatus,
      "aria-hidden": "true",
      ...interactionProps(target, handlers, false),
      children: edge.labels.map((label) => /* @__PURE__ */ jsx2(
        "g",
        {
          className: "edge-label",
          transform: `translate(${label.x} ${label.y})`,
          children: label.kind !== "name" ? /* @__PURE__ */ jsx2(MultiplicityLabel, { label }) : /* @__PURE__ */ jsxs2(Fragment, { children: [
            /* @__PURE__ */ jsx2(
              "rect",
              {
                width: label.width,
                height: label.height,
                rx: "3",
                fill: "var(--canvas,#ffffff)"
              }
            ),
            /* @__PURE__ */ jsx2(
              "text",
              {
                x: label.width / 2,
                textAnchor: "middle",
                fill: "var(--diagram-label,#1f2328)",
                fontSize: "13",
                children: label.text.split("\n").map((line, i) => /* @__PURE__ */ jsx2("tspan", { x: label.width / 2, y: 17 + i * 17, children: line }, i))
              }
            )
          ] })
        },
        label.id
      ))
    }
  );
}

// src/canvas/UMLGeneralizationGroup.jsx
import { jsx as jsx3 } from "react/jsx-runtime";
function generalizationGroupName(group) {
  const constraints = group.type === "generalizationSet" ? `; ${group.complete ? "complete" : "incomplete"}, ${group.disjoint ? "disjoint" : "overlapping"}` : "";
  return `${group.name}: ${group.sourceNames.join(", ")} ${group.realization ? "implement" : "inherit"} ${group.targetName}${constraints}`;
}
function UMLGeneralizationGroup({ group, labels = false, ...props }) {
  const edge = { ...group, type: "generalization" };
  return labels ? /* @__PURE__ */ jsx3(UMLRelationLabels, { ...props, edge, kind: "group" }) : /* @__PURE__ */ jsx3(
    UMLRelation,
    {
      ...props,
      edge,
      kind: "group",
      accessibleName: generalizationGroupName(group)
    }
  );
}

// src/canvas/jumps.mjs
var JUMP = 5;
var END_ROOM = 26;
var BEND_ROOM = JUMP + 2;
var parse = (d) => {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const points = [];
  for (let i = 0; i + 1 < n.length; i += 2)
    points.push({ x: n[i], y: n[i + 1] });
  return points;
};
var num = (v) => String(Math.round(v * 100) / 100);
function lineJumps(scene) {
  const routes = [];
  for (const g of scene.generalizationGroups || [])
    routes.push({ key: `group:${g.id}`, paths: g.paths || [] });
  for (const e of scene.edges || [])
    routes.push({ key: `edge:${e.id}`, paths: e.branchPaths || e.paths || [] });
  const uprights = [];
  for (const r of routes)
    for (const d of r.paths) {
      const p = parse(d);
      for (let i = 1; i < p.length; i++)
        if (Math.abs(p[i].x - p[i - 1].x) < 0.01 && p[i].y !== p[i - 1].y)
          uprights.push({
            key: r.key,
            x: p[i].x,
            y0: Math.min(p[i].y, p[i - 1].y),
            y1: Math.max(p[i].y, p[i - 1].y)
          });
    }
  if (!uprights.length) return /* @__PURE__ */ new Map();
  uprights.sort((a, b) => a.x - b.x);
  const firstAt = (x) => {
    let lo = 0, hi = uprights.length;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (uprights[mid].x < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const jumped = /* @__PURE__ */ new Map();
  for (const r of routes) {
    let any = false;
    const paths = r.paths.map((d) => {
      const p = parse(d);
      if (p.length < 2) return d;
      let out = `M${num(p[0].x)} ${num(p[0].y)}`;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i];
        const level = Math.abs(a.y - b.y) < 0.01 && a.x !== b.x;
        const crossings = [];
        if (level) {
          const dir = b.x > a.x ? 1 : -1;
          const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
          const startRoom = i === 1 ? END_ROOM : BEND_ROOM;
          const endRoom = i === p.length - 1 ? END_ROOM : BEND_ROOM;
          for (let k = firstAt(lo); k < uprights.length; k++) {
            const u = uprights[k];
            if (u.x >= hi) break;
            if (u.key === r.key) continue;
            if (!(u.y0 < a.y - 0.5 && u.y1 > a.y + 0.5)) continue;
            const along = (u.x - a.x) * dir;
            const length = (b.x - a.x) * dir;
            if (along < startRoom || length - along < endRoom) continue;
            crossings.push(u.x);
          }
          crossings.sort((m, n) => (m - n) * dir);
          const kept = [];
          for (const x of crossings)
            if (!kept.length || Math.abs(x - kept.at(-1)) > JUMP * 2 + 2)
              kept.push(x);
          const sweep = dir > 0 ? 0 : 1;
          for (const x of kept) {
            out += ` L${num(x - dir * JUMP)} ${num(a.y)} A${JUMP} ${JUMP} 0 0 ${sweep} ${num(x + dir * JUMP)} ${num(a.y)}`;
            any = true;
          }
        }
        out += ` L${num(b.x)} ${num(b.y)}`;
      }
      return out;
    });
    if (any) jumped.set(r.key, paths);
  }
  return jumped;
}

// src/canvas/highlight.js
var keyFor = (target) => target && `${target.kind}:${target.id}`;
var focusKeys = (focus) => new Set(
  focus ? [
    ...[...focus.nodes].map((id) => `node:${id}`),
    ...[...focus.edges].map((id) => `edge:${id}`),
    ...[...focus.groups].map((id) => `group:${id}`)
  ] : []
);
function createHighlightController(svg, diagram) {
  const records = /* @__PURE__ */ new Map();
  let previousKeys = /* @__PURE__ */ new Set();
  let previousPrimary = null;
  let previousSelection = /* @__PURE__ */ new Set();
  for (const element of svg.querySelectorAll("[data-element-kind]")) {
    const key = keyFor({
      kind: element.dataset.elementKind,
      id: element.dataset.elementId
    });
    if (!records.has(key)) records.set(key, []);
    element.classList.remove("dimmed");
    const markers = [];
    const paths = element.classList.contains("changed") ? [] : element.querySelectorAll(".edge-path");
    for (const path of paths) {
      for (const name of ["marker-start", "marker-end"]) {
        const value = path.getAttribute(name);
        if (value)
          markers.push({
            path,
            name,
            value: value.replace(/-(active|primary)\)$/, ")")
          });
      }
    }
    records.get(key).push({
      element,
      markers,
      highlighted: element.classList.contains("highlighted"),
      primary: element.classList.contains("primary"),
      selected: element.classList.contains("selected"),
      accessible: element.getAttribute("role") === "button"
    });
    if (element.classList.contains("highlighted")) previousKeys.add(key);
    if (element.classList.contains("primary")) previousPrimary = key;
    if (element.classList.contains("selected")) previousSelection.add(key);
  }
  let previousActive = null;
  let previousSelected = null;
  let initialized = false;
  return {
    update(active, selected) {
      if (initialized && sameTarget(active, previousActive) && sameTarget(selected, previousSelected))
        return;
      const focus = focusedElements(diagram, active);
      const nextKeys = focusKeys(focus);
      const primary = keyFor(focus?.primary);
      const selectedKey = keyFor(selected);
      svg.classList.toggle("has-focus", !!focus);
      const changed = /* @__PURE__ */ new Set([
        ...previousKeys,
        ...nextKeys,
        previousPrimary,
        primary,
        ...previousSelection,
        selectedKey
      ]);
      for (const key of changed) {
        for (const record of records.get(key) || []) {
          const updateMarkers = record.highlighted !== nextKeys.has(key) || record.primary !== (key === primary);
          for (const [name, enabled] of [
            ["highlighted", nextKeys.has(key)],
            ["primary", key === primary],
            ["selected", key === selectedKey]
          ]) {
            if (record[name] === enabled) continue;
            record[name] = enabled;
            record.element.classList.toggle(name, enabled);
            if (name === "selected" && record.accessible)
              record.element.setAttribute("aria-pressed", String(enabled));
          }
          if (updateMarkers) {
            const state = record.primary ? "-primary" : record.highlighted ? "-active" : "";
            for (const { path, name: attribute, value } of record.markers)
              path.setAttribute(attribute, value.replace(/\)$/, `${state})`));
          }
        }
      }
      previousKeys = nextKeys;
      previousPrimary = primary;
      previousActive = active;
      previousSelected = selected;
      previousSelection = new Set(selectedKey ? [selectedKey] : []);
      initialized = true;
    }
  };
}

// src/canvas/UMLDiagram.jsx
import { jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var markerStates = ["", "-active", "-primary"];
var changeStates = Object.keys(CHANGE_COLORS).map((change) => `-${change}`);
var markerColor = (state, normal) => state === "-primary" ? "var(--diagram-selection,#9a6700)" : state === "-active" ? "var(--accent,#0969da)" : CHANGE_COLORS[state.slice(1)] || normal;
function UMLPackages({ packages }) {
  if (!packages?.length) return null;
  return /* @__PURE__ */ jsx4("g", { className: "package-layer", "aria-hidden": "true", children: packages.map((p) => /* @__PURE__ */ jsxs3("g", { transform: `translate(${p.x} ${p.y})`, children: [
    /* @__PURE__ */ jsx4(
      "rect",
      {
        width: p.width,
        height: p.height,
        rx: "10",
        fill: "var(--diagram-package,rgba(130,140,155,0.07))",
        stroke: "var(--diagram-package-border,rgba(130,140,155,0.3))",
        vectorEffect: "non-scaling-stroke"
      }
    ),
    /* @__PURE__ */ jsx4(
      "text",
      {
        x: "14",
        y: "21",
        fill: "var(--diagram-muted,#59636e)",
        fontSize: "12.5",
        fontWeight: "600",
        children: p.name
      }
    )
  ] }, p.name)) });
}
var UMLDiagram = memo(function UMLDiagram2({
  diagram,
  active = null,
  selected = null,
  handlers,
  backgroundURL
}) {
  const markerId = `inheritance-${useId().replaceAll(":", "")}`;
  const states = useMemo(
    () => diagram.edges.some((edge) => isChanged(edge.changeStatus)) ? [...markerStates, ...changeStates] : markerStates,
    [diagram]
  );
  const svgRef = useRef(null);
  const highlight = useRef(null);
  const latestHandlers = useRef(handlers);
  const interactive = !!handlers;
  const [loadedBackground, setLoadedBackground] = useState(null);
  const bitmap = interactive && !!backgroundURL && loadedBackground === backgroundURL;
  const focus = useMemo(
    () => focusedElements(diagram, active),
    [diagram, active]
  );
  const stableHandlers = useMemo(
    () => interactive ? {
      onHover: (...args) => latestHandlers.current.onHover(...args),
      onFocus: (...args) => latestHandlers.current.onFocus(...args),
      onActivate: (...args) => latestHandlers.current.onActivate(...args)
    } : void 0,
    [interactive]
  );
  useLayoutEffect(() => {
    latestHandlers.current = handlers;
  }, [handlers]);
  const initial = useMemo(
    () => ({
      active: interactive ? null : active,
      selected,
      focus: interactive ? null : focusedElements(diagram, active)
    }),
    [diagram, interactive]
  );
  useLayoutEffect(() => {
    highlight.current = createHighlightController(svgRef.current, diagram);
    return () => {
      highlight.current = null;
    };
  }, [diagram, initial, bitmap]);
  useLayoutEffect(() => {
    highlight.current.update(interactive ? null : active, selected);
  }, [diagram, active, selected, initial, interactive, bitmap]);
  const jumps = useMemo(() => lineJumps(diagram), [diagram]);
  const geometry = useMemo(() => {
    const { focus: focus2, selected: selected2 } = initial;
    const handlers2 = stableHandlers;
    return /* @__PURE__ */ jsxs3(
      "svg",
      {
        ref: svgRef,
        className: interactive ? bitmap ? "diagram-hit-layer" : "diagram-base" : focus2 ? "has-focus" : void 0,
        xmlns: "http://www.w3.org/2000/svg",
        width: diagram.width,
        height: diagram.height,
        viewBox: `0 0 ${diagram.width} ${diagram.height}`,
        role: handlers2 ? "group" : "img",
        "aria-label": diagram.title,
        textRendering: "geometricPrecision",
        style: {
          fontFamily: "-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif"
        },
        children: [
          /* @__PURE__ */ jsxs3("defs", { children: [
            states.map((state) => /* @__PURE__ */ jsx4(
              "marker",
              {
                id: `${markerId}-DEPENDENCY${state}`,
                markerWidth: "12",
                markerHeight: "12",
                refX: "10",
                refY: "6",
                orient: "auto",
                markerUnits: "userSpaceOnUse",
                children: /* @__PURE__ */ jsx4(
                  "path",
                  {
                    d: "M1 1 L10 6 L1 11",
                    fill: "none",
                    stroke: markerColor(state, "var(--diagram-edge,#59636e)"),
                    strokeWidth: "1.4"
                  }
                )
              },
              `dependency${state}`
            )),
            ["SHARED", "COMPOSITE"].flatMap(
              (aggregation) => states.map((state) => /* @__PURE__ */ jsx4(
                "marker",
                {
                  id: `${markerId}-${aggregation}${state}`,
                  markerWidth: "15",
                  markerHeight: "12",
                  refX: "1",
                  refY: "6",
                  orient: "auto-start-reverse",
                  markerUnits: "userSpaceOnUse",
                  children: /* @__PURE__ */ jsx4(
                    "path",
                    {
                      d: "M1 6 L7 1 L13 6 L7 11 Z",
                      fill: aggregation === "COMPOSITE" ? markerColor(state, "var(--diagram-edge,#59636e)") : "var(--canvas,#ffffff)",
                      stroke: markerColor(state, "var(--diagram-edge,#59636e)"),
                      strokeWidth: "1.4"
                    }
                  )
                },
                `${aggregation}${state}`
              ))
            ),
            states.map((state) => /* @__PURE__ */ jsx4(
              "marker",
              {
                id: `${markerId}${state}`,
                markerWidth: "13",
                markerHeight: "12",
                refX: "11",
                refY: "6",
                orient: "auto",
                markerUnits: "userSpaceOnUse",
                children: /* @__PURE__ */ jsx4(
                  "path",
                  {
                    d: "M1 1 L11 6 L1 11 Z",
                    fill: "var(--canvas,#ffffff)",
                    stroke: markerColor(
                      state,
                      "var(--diagram-inheritance,#59636e)"
                    ),
                    strokeWidth: "1.4"
                  }
                )
              },
              state
            ))
          ] }),
          /* @__PURE__ */ jsx4(UMLPackages, { packages: diagram.packages }),
          /* @__PURE__ */ jsxs3("g", { className: "relation-routes", children: [
            (diagram.generalizationGroups || []).map((group) => /* @__PURE__ */ jsx4(
              UMLGeneralizationGroup,
              {
                jumps: jumps.get(`group:${group.id}`),
                ...{ group, focus: focus2, selected: selected2, handlers: handlers2, markerId }
              },
              group.id
            )),
            diagram.edges.map((edge) => /* @__PURE__ */ jsx4(
              UMLRelation,
              {
                jumps: jumps.get(`edge:${edge.id}`),
                ...{ edge, focus: focus2, selected: selected2, handlers: handlers2, markerId }
              },
              edge.id
            ))
          ] }),
          /* @__PURE__ */ jsxs3("g", { className: "relation-label-layer", children: [
            (diagram.generalizationGroups || []).map((group) => /* @__PURE__ */ jsx4(
              UMLGeneralizationGroup,
              {
                labels: true,
                ...{ group, focus: focus2, selected: selected2, handlers: handlers2 }
              },
              group.id
            )),
            diagram.edges.map((edge) => /* @__PURE__ */ jsx4(
              UMLRelationLabels,
              {
                ...{ edge, focus: focus2, selected: selected2, handlers: handlers2 }
              },
              edge.id
            ))
          ] }),
          /* @__PURE__ */ jsx4("g", { className: "node-layer", children: diagram.nodes.map((node) => /* @__PURE__ */ jsx4(UMLNode, { ...{ node, focus: focus2, selected: selected2, handlers: handlers2 } }, node.id)) })
        ]
      }
    );
  }, [
    diagram,
    initial,
    stableHandlers,
    markerId,
    interactive,
    bitmap,
    states,
    jumps
  ]);
  const overlay = useMemo(() => {
    if (!interactive || !focus) return null;
    const index2 = interactionIndex(diagram);
    const groups = [...focus.groups].map((id) => index2.groups.get(id));
    const edges = [...focus.edges].map((id) => index2.edges.get(id));
    const nodes = [...focus.nodes].map((id) => index2.nodes.get(id)).filter(Boolean);
    return /* @__PURE__ */ jsxs3(
      "svg",
      {
        className: "diagram-overlay",
        width: diagram.width,
        height: diagram.height,
        viewBox: `0 0 ${diagram.width} ${diagram.height}`,
        "aria-hidden": "true",
        textRendering: "geometricPrecision",
        style: {
          fontFamily: "-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif"
        },
        children: [
          /* @__PURE__ */ jsxs3("g", { className: "relation-routes", children: [
            groups.map((group) => /* @__PURE__ */ jsx4(
              UMLGeneralizationGroup,
              {
                jumps: jumps.get(`group:${group.id}`),
                ...{ group, focus, selected, markerId }
              },
              group.id
            )),
            edges.map((edge) => /* @__PURE__ */ jsx4(
              UMLRelation,
              {
                jumps: jumps.get(`edge:${edge.id}`),
                ...{ edge, focus, selected, markerId }
              },
              edge.id
            ))
          ] }),
          /* @__PURE__ */ jsxs3("g", { className: "relation-label-layer", children: [
            groups.map((group) => /* @__PURE__ */ jsx4(
              UMLGeneralizationGroup,
              {
                labels: true,
                ...{ group, focus, selected }
              },
              group.id
            )),
            edges.map((edge) => /* @__PURE__ */ jsx4(UMLRelationLabels, { ...{ edge, focus, selected } }, edge.id))
          ] }),
          /* @__PURE__ */ jsx4("g", { className: "node-layer", children: nodes.map((node) => /* @__PURE__ */ jsx4(
            UMLNode,
            {
              idPrefix: `overlay-${markerId}-`,
              ...{ node, focus, selected }
            },
            node.id
          )) })
        ]
      },
      `${focus.primary.kind}:${focus.primary.id}`
    );
  }, [diagram, focus, selected, markerId, interactive, jumps]);
  if (!interactive) return geometry;
  return /* @__PURE__ */ jsxs3(
    "div",
    {
      className: `uml-diagram${focus ? " has-focus" : ""}`,
      style: { width: diagram.width, height: diagram.height },
      children: [
        interactive && backgroundURL && // eslint-disable-next-line envui/no-raw-graphics -- the diagram's own bitmap backdrop, at the diagram's pixel size under its SVG geometry, not a picture at one of envUI's sizes
        /* @__PURE__ */ jsx4(
          "img",
          {
            className: `diagram-background${bitmap ? " ready" : ""}`,
            src: backgroundURL,
            width: diagram.width,
            height: diagram.height,
            alt: "",
            draggable: false,
            onLoad: () => setLoadedBackground(backgroundURL)
          }
        ),
        geometry,
        overlay
      ]
    }
  );
});

// src/canvas/useDiagramCamera.js
import { useLayoutEffect as useLayoutEffect2, useMemo as useMemo2, useRef as useRef2 } from "react";

// src/canvas/camera.js
var WHEEL_ZOOM_SENSITIVITY = 15e-4;
var PINCH_GESTURE_SENSITIVITY = 0.15;
var PAN_EASING_MS = 50;
var DRAG_EASING_MS = 28;
var ZOOM_EASING_MS = 90;
var clampScale = (scale) => Math.max(0.08, Math.min(3.5, scale));
var MAX_FIT_SCALE = 1.5;
var FIT_PADDING = 24;
var WHOLE_READABLE = 0.6;
var FOCUS_READABLE = 0.5;
var FAR_SCALE = 0.6;
var NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
var GRID_OVERHANG = 64;
var GRID_LEVELS = 8;
function createCamera({
  canvasRef,
  worldRef,
  onZoom,
  onTap,
  onMotion,
  insets = () => NO_INSETS,
  // A press on an element drags it, when this says it may: `start(target,
  // point)` returns whether it takes the press; `move(point)` follows the
  // pointer and `end(moved)` lets go. Points are in diagram coordinates.
  elementDrag = null
}) {
  let camera = { x: 0, y: 0, scale: 1, fitted: true };
  let destination = { ...camera };
  let activeKey = null;
  let motionFrame = null;
  let motionTime = 0;
  let easing = PAN_EASING_MS;
  let reducedMotion = false;
  let grid = null;
  let gridLevel = null;
  let zoomReadout = null;
  let drag = null;
  let moved = false;
  let initialFocus = [];
  const cameras = /* @__PURE__ */ new Map();
  const pointers = /* @__PURE__ */ new Map();
  function cancelMotion() {
    if (motionFrame !== null) cancelAnimationFrame(motionFrame);
    motionFrame = null;
    destination = { ...camera };
  }
  let lod = null;
  function paint(moving = false) {
    const world = worldRef.current;
    world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
    if (moving) world.classList.add("moving");
    else world.classList.remove("moving");
    const level = camera.scale < FAR_SCALE ? "far" : "near";
    if (level !== lod) {
      lod = level;
      if (world.dataset) world.dataset.lod = level;
    }
    if (grid) {
      const level2 = 2 ** (Math.floor(Math.log2(camera.scale) * GRID_LEVELS) / GRID_LEVELS);
      const step = 20 * 2 ** Math.ceil(Math.log2(16 / (20 * level2)));
      const raster = step * level2;
      const spacing = step * camera.scale;
      const phase = (n) => (n % spacing + spacing) % spacing;
      if (gridLevel !== level2) {
        gridLevel = level2;
        const fine = Math.max(0, Math.min(1, raster / 16 - 1));
        grid.style.backgroundImage = [fine, 1 - fine].map(
          (opacity) => `radial-gradient(color-mix(in srgb,var(--grid) ${opacity * 100}%,transparent) 0.7px,transparent 0.7px)`
        ).join(",");
        grid.style.backgroundSize = `${raster / 2}px ${raster / 2}px,${raster}px ${raster}px`;
        grid.style.backgroundPosition = `${GRID_OVERHANG - raster / 4}px ${GRID_OVERHANG - raster / 4}px,${GRID_OVERHANG - raster / 2}px ${GRID_OVERHANG - raster / 2}px`;
      }
      grid.style.transform = `translate3d(${phase(camera.x)}px,${phase(camera.y)}px,0) scale(${camera.scale / level2})`;
    }
    const value = Math.round(camera.scale * 100);
    if (value !== zoomReadout) {
      zoomReadout = value;
      onZoom(value);
    }
  }
  function snapTo(next) {
    cancelMotion();
    camera = { ...next };
    destination = { ...next };
    paint();
  }
  function animateMotion(time) {
    const elapsed = Math.max(0, Math.min(time - motionTime, 64));
    motionTime = time;
    const scaleGap = Math.log(destination.scale / camera.scale);
    const dx = destination.x - camera.x;
    const dy = destination.y - camera.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.05 && Math.abs(scaleGap) < 1e-4) {
      motionFrame = null;
      camera = { ...destination };
      paint();
      return;
    }
    const amount = 1 - Math.exp(-elapsed / easing);
    const scale = camera.scale * Math.exp(scaleGap * amount);
    const progress = Math.abs(destination.scale - camera.scale) > 1e-10 ? (scale - camera.scale) / (destination.scale - camera.scale) : amount;
    camera = {
      x: camera.x + dx * progress,
      y: camera.y + dy * progress,
      scale,
      fitted: false
    };
    paint(true);
    motionFrame = requestAnimationFrame(animateMotion);
  }
  function moveTo(next, duration) {
    if (reducedMotion) {
      snapTo(next);
      return;
    }
    destination = { ...next };
    easing = duration;
    camera.fitted = false;
    if (motionFrame === null) {
      motionTime = performance.now();
      motionFrame = requestAnimationFrame(animateMotion);
    }
  }
  function readInsets() {
    return { ...NO_INSETS, ...insets(canvasRef.current) || {} };
  }
  function visibleArea(i = readInsets(), { fullWidth = false } = {}) {
    const w = canvasRef.current.clientWidth;
    const h = canvasRef.current.clientHeight;
    const rightInset = fullWidth ? 0 : i.right;
    const left = i.left + rightInset < w * 0.6 ? i.left : 0;
    const right = i.left + rightInset < w * 0.6 ? rightInset : 0;
    const top = i.top + i.bottom < h * 0.6 ? i.top : 0;
    const bottom = i.top + i.bottom < h * 0.6 ? i.bottom : 0;
    return {
      x: left,
      y: top,
      width: Math.max(1, w - left - right),
      height: Math.max(1, h - top - bottom)
    };
  }
  function fit(animate = true) {
    const b = worldRef.current.querySelector("svg").viewBox.baseVal;
    const area = visibleArea();
    const scale = Math.min(
      Math.max(1, area.width - 2 * FIT_PADDING) / b.width,
      Math.max(1, area.height - 2 * FIT_PADDING) / b.height,
      MAX_FIT_SCALE
    );
    const next = {
      x: area.x + (area.width - b.width * scale) / 2,
      y: area.y + (area.height - b.height * scale) / 2,
      scale,
      fitted: true
    };
    if (animate) moveTo(next, ZOOM_EASING_MS);
    else snapTo(next);
  }
  function initialCamera() {
    fit(false);
    if (camera.scale >= WHOLE_READABLE || !initialFocus.length) return;
    const anchors = initialFocus.map((id) => {
      const node = worldRef.current.querySelector(
        `.node[data-node-id="${id}"]`
      );
      const m = node.transform.baseVal.consolidate().matrix;
      const r = node.querySelector("rect");
      return {
        x: m.e,
        y: m.f,
        w: Number(r.getAttribute("width")),
        h: Number(r.getAttribute("height"))
      };
    });
    const x = (Math.min(...anchors.map((n) => n.x)) + Math.max(...anchors.map((n) => n.x + n.w))) / 2;
    const y = (Math.min(...anchors.map((n) => n.y)) + Math.max(...anchors.map((n) => n.y + n.h))) / 2;
    const area = visibleArea();
    const width = Math.max(...anchors.map((n) => n.x + n.w)) - Math.min(...anchors.map((n) => n.x));
    const height = Math.max(...anchors.map((n) => n.y + n.h)) - Math.min(...anchors.map((n) => n.y));
    const focusScale = Math.min(
      0.7,
      (area.width - 2 * FIT_PADDING) / Math.max(1, width),
      (area.height - 2 * FIT_PADDING) / Math.max(1, height)
    );
    if (focusScale < FOCUS_READABLE) return;
    const scale = Math.max(camera.scale, focusScale);
    const b = worldRef.current.querySelector("svg").viewBox.baseVal;
    const within = (offset, start, size, extent) => {
      const low = start + size - FIT_PADDING - extent * scale;
      const high = start + FIT_PADDING;
      return low > high ? start + (size - extent * scale) / 2 : Math.min(high, Math.max(low, offset));
    };
    snapTo({
      scale,
      x: within(
        area.x + area.width / 2 - x * scale,
        area.x,
        area.width,
        b.width
      ),
      y: within(
        area.y + area.height / 2 - y * scale,
        area.y,
        area.height,
        b.height
      ),
      fitted: false
    });
  }
  function zoomTo(scale, x = canvasRef.current.clientWidth / 2, y = canvasRef.current.clientHeight / 2, duration = ZOOM_EASING_MS) {
    scale = clampScale(scale);
    const ratio = scale / destination.scale;
    moveTo(
      {
        x: x - (x - destination.x) * ratio,
        y: y - (y - destination.y) * ratio,
        scale,
        fitted: false
      },
      duration
    );
  }
  function pinchZoomBy(delta, x, y) {
    zoomTo(destination.scale * Math.exp(delta), x, y);
  }
  function pan(dx, dy, duration = PAN_EASING_MS) {
    const next = {
      ...destination,
      x: destination.x + dx,
      y: destination.y + dy,
      fitted: false
    };
    if (duration) moveTo(next, duration);
    else snapTo(next);
  }
  function clearPointers(canvas = canvasRef.current) {
    if (drag?.element) {
      drag.element = false;
      elementDrag?.end(false);
    }
    for (const id of pointers.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
    drag = null;
    canvas.classList.remove("dragging", "moving");
  }
  function restoreView(key, focusIds = []) {
    cancelMotion();
    clearPointers();
    if (activeKey) cameras.set(activeKey, { ...camera });
    initialFocus = focusIds;
    activeKey = key;
    if (cameras.has(activeKey)) {
      snapTo(cameras.get(activeKey));
    } else initialCamera();
  }
  function focusNode(id, rightInset = 0) {
    const node = worldRef.current.querySelector(`.node[data-node-id="${id}"]`);
    if (!node) return;
    cancelMotion();
    const m = node.transform.baseVal.consolidate().matrix;
    const r = node.querySelector("rect");
    const area = visibleArea();
    const freeWidth = Math.max(1, area.width - rightInset);
    const scale = Math.max(camera.scale, 0.85);
    moveTo(
      {
        scale,
        x: area.x + freeWidth / 2 - (m.e + Number(r.getAttribute("width")) / 2) * scale,
        y: area.y + area.height / 2 - (m.f + Number(r.getAttribute("height")) / 2) * scale,
        fitted: false
      },
      ZOOM_EASING_MS
    );
  }
  function focusNodes(ids, rightInset = 0) {
    const boxes = ids.map(
      (id) => worldRef.current.querySelector(`.node[data-node-id="${id}"]`)
    ).filter(Boolean).map((node) => {
      const m = node.transform.baseVal.consolidate().matrix;
      const r = node.querySelector("rect");
      return {
        x: m.e,
        y: m.f,
        right: m.e + Number(r.getAttribute("width")),
        bottom: m.f + Number(r.getAttribute("height"))
      };
    });
    if (!boxes.length) return;
    cancelMotion();
    const left = Math.min(...boxes.map((b) => b.x)), top = Math.min(...boxes.map((b) => b.y)), right = Math.max(...boxes.map((b) => b.right)), bottom = Math.max(...boxes.map((b) => b.bottom));
    const area = visibleArea();
    const freeWidth = Math.max(1, area.width - rightInset);
    const fits = Math.min(
      (freeWidth - 2 * FIT_PADDING) / Math.max(1, right - left),
      (area.height - 2 * FIT_PADDING) / Math.max(1, bottom - top)
    );
    const scale = clampScale(
      Math.min(Math.max(camera.scale, 0.85), Math.max(0.3, fits))
    );
    moveTo(
      {
        scale,
        x: area.x + freeWidth / 2 - (left + right) / 2 * scale,
        y: area.y + area.height / 2 - (top + bottom) / 2 * scale,
        fitted: false
      },
      ZOOM_EASING_MS
    );
  }
  function revealNode(id) {
    const node = worldRef.current.querySelector(`.node[data-node-id="${id}"]`);
    if (!node) return;
    const m = node.transform.baseVal.consolidate().matrix;
    const r = node.querySelector("rect");
    const left = destination.x + m.e * destination.scale;
    const top = destination.y + m.f * destination.scale;
    const width = Number(r.getAttribute("width")) * destination.scale;
    const height = Number(r.getAttribute("height")) * destination.scale;
    const i = readInsets();
    const area = visibleArea(i, { fullWidth: true });
    const shift = (start, size, origin, available) => size > available - 48 ? origin + (available - size) / 2 - start : start < origin + 24 ? origin + 24 - start : start + size > origin + available - 24 ? origin + available - 24 - start - size : 0;
    let dx = shift(left, width, area.x, area.width);
    const dy = shift(top, height, area.y, area.height);
    for (const o of i.obstacles || []) {
      const x = left + dx, y = top + dy;
      if (x >= o.right || x + width <= o.left || y >= o.bottom || y + height <= o.top)
        continue;
      const room = o.left - area.x;
      if (room >= width + 48) dx = o.left - 24 - width - left;
      else if (room > 0) dx = area.x + (room - width) / 2 - left;
    }
    if (dx || dy) {
      pan(dx, dy, motionFrame === null ? 0 : easing);
    }
  }
  function gesture() {
    const p = [...pointers.values()];
    if (p.length < 2) return null;
    return {
      x: (p[0].x + p[1].x) / 2,
      y: (p[0].y + p[1].y) / 2,
      d: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)
    };
  }
  function attach() {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    grid = canvas.querySelector(".canvas-grid");
    gridLevel = null;
    if (grid)
      grid.style.transformOrigin = `${GRID_OVERHANG}px ${GRID_OVERHANG}px`;
    const cleanup = [];
    const listen = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      cleanup.push(() => target.removeEventListener(type, handler, options));
    };
    const position = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const inDiagram = (p) => ({
      x: (p.x - camera.x) / camera.scale,
      y: (p.y - camera.y) / camera.scale
    });
    const letGo = (moved2) => {
      if (!drag?.element) return;
      drag.element = false;
      elementDrag?.end(moved2);
    };
    const motionPreference = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    reducedMotion = motionPreference?.matches || false;
    if (motionPreference)
      listen(motionPreference, "change", (e) => {
        reducedMotion = e.matches;
        if (reducedMotion) snapTo(destination);
      });
    paint();
    listen(
      canvas,
      "wheel",
      (e) => {
        e.preventDefault();
        if (!e.deltaY) return;
        onMotion?.();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
        const p = position(e);
        pinchZoomBy(-e.deltaY * unit * WHEEL_ZOOM_SENSITIVITY, p.x, p.y);
      },
      { passive: false }
    );
    listen(canvas, "pointerdown", (e) => {
      if (e.button !== 0) return;
      cancelMotion();
      moved = false;
      const p = position(e);
      pointers.set(e.pointerId, p);
      canvas.setPointerCapture(e.pointerId);
      if (pointers.size > 1) letGo(false);
      drag = {
        startX: p.x,
        startY: p.y,
        lastX: p.x,
        lastY: p.y,
        moved: false,
        target: e.target,
        gesture: gesture(),
        element: pointers.size === 1 && !!elementDrag?.start(e.target, inDiagram(p))
      };
      canvas.classList.add(drag.element ? "moving" : "dragging");
    });
    listen(canvas, "pointermove", (e) => {
      if (!pointers.has(e.pointerId) || !drag) return;
      const p = position(e);
      pointers.set(e.pointerId, p);
      const g = gesture();
      if (g && drag.gesture) {
        const old = drag.gesture;
        pan(g.x - old.x, g.y - old.y, DRAG_EASING_MS);
        if (old.d > 0)
          zoomTo(destination.scale * g.d / old.d, g.x, g.y, DRAG_EASING_MS);
        drag.moved = true;
        if (!moved) onMotion?.();
        moved = true;
        drag.gesture = g;
      } else if (g) drag.gesture = g;
      else if (drag.element) {
        if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 4)
          drag.moved = true;
        if (drag.moved && !moved) onMotion?.();
        if (drag.moved) {
          moved = true;
          elementDrag.move(inDiagram(p));
        }
      } else {
        const wasMoved = drag.moved;
        if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 4)
          drag.moved = true;
        if (drag.moved && !moved) onMotion?.();
        if (drag.moved) moved = true;
        if (drag.moved)
          pan(
            p.x - (wasMoved ? drag.lastX : drag.startX),
            p.y - (wasMoved ? drag.lastY : drag.startY),
            DRAG_EASING_MS
          );
        drag.lastX = p.x;
        drag.lastY = p.y;
      }
    });
    function pointerEnd(e) {
      if (!pointers.has(e.pointerId)) return;
      if (e.type === "pointercancel") moved = true;
      pointers.delete(e.pointerId);
      if (!pointers.size) {
        letGo(e.type === "pointerup" && !!drag?.moved);
        if (e.type === "pointerup" && drag && !drag.moved && drag.target)
          onTap?.(drag.target);
        drag = null;
        canvas.classList.remove("dragging", "moving");
      } else {
        const p = [...pointers.values()][0];
        drag = {
          startX: p.x,
          startY: p.y,
          lastX: p.x,
          lastY: p.y,
          moved: true,
          gesture: gesture()
        };
      }
    }
    listen(canvas, "pointerup", pointerEnd);
    listen(canvas, "pointercancel", pointerEnd);
    listen(document, "keydown", (e) => {
      if (e.target.matches("input,textarea,[contenteditable='true']")) return;
      if (e.key === "+" || e.key === "=") {
        zoomTo(destination.scale * 1.25);
        e.preventDefault();
      }
      if (e.key === "-") {
        zoomTo(destination.scale / 1.25);
        e.preventDefault();
      }
      if (e.key === "0") {
        fit();
        e.preventDefault();
      }
    });
    let safariScale = 1;
    listen(
      canvas,
      "gesturestart",
      (e) => {
        e.preventDefault();
        onMotion?.();
        cancelMotion();
        safariScale = 1;
      },
      { passive: false }
    );
    listen(
      canvas,
      "gesturechange",
      (e) => {
        e.preventDefault();
        if (!(e.scale > 0)) return;
        onMotion?.();
        const p = position(e);
        pinchZoomBy(
          Math.log(e.scale / safariScale) * PINCH_GESTURE_SENSITIVITY,
          p.x,
          p.y
        );
        safariScale = e.scale;
      },
      { passive: false }
    );
    listen(canvas, "gestureend", (e) => e.preventDefault(), { passive: false });
    let width = canvas.clientWidth;
    let height = canvas.clientHeight;
    const observer = new ResizeObserver(() => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === width && h === height) return;
      if (w !== width && h === height) {
        camera.fitted = false;
        destination.fitted = false;
        paint();
      } else if (destination.fitted) fit(false);
      else {
        cancelMotion();
        pan((w - width) / 2, (h - height) / 2, 0);
      }
      width = w;
      height = h;
    });
    observer.observe(canvas);
    return () => {
      cleanup.forEach((remove) => remove());
      observer.disconnect();
      cancelMotion();
      clearPointers(canvas);
      grid = null;
      gridLevel = null;
    };
  }
  return {
    attach,
    restoreView,
    focusNode,
    focusNodes,
    revealNode,
    hasDragged: () => moved,
    fit,
    reset: () => zoomTo(1),
    zoomBy: (factor) => zoomTo(destination.scale * factor)
  };
}

// src/canvas/useDiagramCamera.js
function useDiagramCamera({
  canvasRef,
  worldRef,
  diagram,
  focusRequest,
  onZoom,
  onTap,
  onMotion,
  insets,
  elementDrag = null
}) {
  const callbacks = useRef2({ onZoom, onTap, onMotion, insets, elementDrag });
  const controls = useMemo2(
    () => createCamera({
      canvasRef,
      worldRef,
      onZoom: (value) => callbacks.current.onZoom(value),
      onTap: (element) => callbacks.current.onTap(element),
      onMotion: () => callbacks.current.onMotion(),
      insets: (canvas) => {
        const value = callbacks.current.insets;
        return typeof value === "function" ? value(canvas) : value;
      },
      elementDrag: {
        start: (target, point) => !!callbacks.current.elementDrag?.start(target, point),
        move: (point) => callbacks.current.elementDrag?.move(point),
        end: (moved) => callbacks.current.elementDrag?.end(moved)
      }
    }),
    // A new camera implementation during Vite refresh needs a new controller.
    [createCamera]
  );
  useLayoutEffect2(() => {
    callbacks.current = { onZoom, onTap, onMotion, insets, elementDrag };
  }, [onZoom, onTap, onMotion, insets, elementDrag]);
  useLayoutEffect2(() => {
    controls.restoreView(diagram.key, diagram.initialFocus);
  }, [controls, diagram.key, diagram.initialFocus]);
  useLayoutEffect2(() => {
    if (focusRequest?.ids)
      controls.focusNodes(focusRequest.ids, focusRequest.rightInset);
    else if (focusRequest)
      controls.focusNode(focusRequest.id, focusRequest.rightInset);
  }, [controls, focusRequest]);
  useLayoutEffect2(() => controls.attach(), [controls]);
  return controls;
}

// src/canvas/DiagramCanvas.jsx
import { jsx as jsx5, jsxs as jsxs4 } from "react/jsx-runtime";
var DiagramCanvas = memo2(
  forwardRef(function DiagramCanvas2({
    diagram,
    selected,
    hovered,
    focusRequest,
    backgroundURL,
    fitInsets,
    onSelect,
    onZoom,
    onHover,
    onClearHover,
    elementDrag = null
  }, ref) {
    const canvasRef = useRef3(null), worldRef = useRef3(null);
    const [focused, setFocused] = useState2(null);
    const clearTransient = useCallback(() => {
      onClearHover();
      setFocused(null);
    }, [onClearHover]);
    const controls = useDiagramCamera({
      canvasRef,
      worldRef,
      diagram,
      focusRequest,
      onZoom,
      // A background tap has no model target and clears selection. The camera
      // invokes this only for taps, so panning and zooming retain selection.
      onTap: (element) => onSelect(readTarget(element)),
      onMotion: clearTransient,
      insets: fitInsets,
      elementDrag
    });
    useImperativeHandle(ref, () => controls, [controls]);
    useLayoutEffect3(() => {
      if (selected?.kind === "node") controls.revealNode(selected.id);
    }, [controls, diagram.key, diagram.initialFocus, selected]);
    useLayoutEffect3(clearTransient, [
      clearTransient,
      diagram.key,
      diagram.initialFocus
    ]);
    useLayoutEffect3(clearTransient, [clearTransient, selected]);
    useEffect(() => {
      const escape = (e) => {
        if (e.key === "Escape") clearTransient();
      };
      document.addEventListener("keydown", escape);
      return () => document.removeEventListener("keydown", escape);
    }, [clearTransient]);
    const handlers = {
      onHover,
      onFocus: (value) => setFocused((old) => sameTarget(old, value) ? old : value),
      onActivate: (value, e) => {
        if (e.type === "keydown" || !controls.hasDragged()) onSelect(value);
      }
    };
    return /* @__PURE__ */ jsxs4(
      "main",
      {
        ref: canvasRef,
        id: "canvas",
        className: elementDrag ? "arrangeable" : void 0,
        "aria-label": "Interactive diagram",
        onPointerLeave: () => onHover(null),
        children: [
          /* @__PURE__ */ jsx5("div", { className: "canvas-grid", "aria-hidden": "true" }),
          /* @__PURE__ */ jsx5("div", { ref: worldRef, id: "world", children: /* @__PURE__ */ jsx5(
            UMLDiagram,
            {
              diagram,
              active: hovered || focused || selected,
              selected,
              backgroundURL,
              handlers
            }
          ) })
        ]
      }
    );
  })
);

// src/canvas/useSVGExport.js
import { useEffect as useEffect2, useState as useState3 } from "react";
var THEME_VARS = [
  "--canvas",
  "--surface",
  "--text",
  "--diagram-border",
  "--diagram-divider",
  "--diagram-edge",
  "--diagram-inheritance",
  "--diagram-label",
  "--diagram-muted",
  "--diagram-attribute",
  "--change-added",
  "--change-modified",
  "--change-removed"
];
var EMPTY_URLS = { diagramURL: void 0, backgroundURL: void 0 };
function resolvedColours(element) {
  const declared = getComputedStyle(element);
  const probe = document.createElement("span");
  probe.hidden = true;
  element.appendChild(probe);
  const colours = /* @__PURE__ */ new Map();
  for (const name of THEME_VARS) {
    if (!declared.getPropertyValue(name).trim()) continue;
    probe.style.color = `var(${name})`;
    colours.set(name, getComputedStyle(probe).color);
  }
  probe.remove();
  return colours;
}
function useSVGExport(svgSource, theme, scope, fade = false) {
  const [urls, setURLs] = useState3(EMPTY_URLS);
  useEffect2(() => {
    const svg = new DOMParser().parseFromString(
      svgSource,
      "image/svg+xml"
    ).documentElement;
    const colours = resolvedColours(scope?.current || document.documentElement);
    for (const [name, colour] of colours) svg.style.setProperty(name, colour);
    svg.querySelectorAll(".selected,.dimmed").forEach((n) => n.classList.remove("selected", "dimmed"));
    const unchanged = '[data-change="unchanged"]';
    const faded = fade ? [
      ...svg.querySelectorAll(
        `${unchanged} :is(rect,path,line,polyline,polygon)`
      )
    ].map((element) => [element, "0.4"]) : [];
    if (fade)
      for (const text of svg.querySelectorAll(`${unchanged} text`))
        faded.push([text, "0.72"]);
    for (const [element, opacity] of faded)
      element.setAttribute("opacity", opacity);
    const backgroundURL = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(svg)], {
        type: "image/svg+xml"
      })
    );
    const background = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "rect"
    );
    background.setAttribute("width", svg.viewBox.baseVal.width);
    background.setAttribute("height", svg.viewBox.baseVal.height);
    background.setAttribute("fill", colours.get("--canvas") ?? "#ffffff");
    svg.insertBefore(background, svg.firstChild);
    for (const [element] of faded) element.removeAttribute("opacity");
    const diagramURL = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(svg)], {
        type: "image/svg+xml"
      })
    );
    setURLs({ diagramURL, backgroundURL, source: svgSource, theme, fade });
    return () => {
      URL.revokeObjectURL(diagramURL);
      URL.revokeObjectURL(backgroundURL);
    };
  }, [svgSource, theme, fade]);
  return urls.source === svgSource && urls.theme === theme && urls.fade === fade ? urls : EMPTY_URLS;
}

// src/viewer/DiagramViewer.jsx
import { Dialog, useTheme, useThemePreference } from "@envsemble/envui";

// src/ui/EmptyState.jsx
import { createElement } from "react";
import { Column, Text } from "@envsemble/envui";
import { jsx as jsx6, jsxs as jsxs5 } from "react/jsx-runtime";
function EmptyState({
  title,
  description,
  headingLevel = 4,
  className
}) {
  return /* @__PURE__ */ jsxs5(
    Column,
    {
      gap: 2,
      className: `coord-empty-state${className ? ` ${className}` : ""}`,
      children: [
        /* @__PURE__ */ jsx6(
          Text,
          {
            render: createElement(`h${headingLevel}`),
            variant: "title",
            className: "coord-section-heading",
            children: title
          }
        ),
        description && /* @__PURE__ */ jsx6(Text, { variant: "body-sm", children: description })
      ]
    }
  );
}

// src/viewer/ViewerToolbar.jsx
import { forwardRef as forwardRef2 } from "react";
import { Button as Button2, Text as Text3, ThemeToggle, Toolbar as Toolbar4 } from "@envsemble/envui";

// src/ui/ExportMenu.jsx
import { Menu, Toolbar } from "@envsemble/envui";

// src/ui/icons.jsx
import { IconChevronLeft } from "@envsemble/envui/icons/ChevronLeft";
import { IconChevronRight } from "@envsemble/envui/icons/ChevronRight";
import { IconClose } from "@envsemble/envui/icons/Close";
import { IconCode } from "@envsemble/envui/icons/Code";
import { IconDatabase } from "@envsemble/envui/icons/Database";
import { IconDescription } from "@envsemble/envui/icons/Description";
import { IconDifference } from "@envsemble/envui/icons/Difference";
import { IconDownload } from "@envsemble/envui/icons/Download";
import { IconEditNote } from "@envsemble/envui/icons/EditNote";
import { IconExpandLess } from "@envsemble/envui/icons/ExpandLess";
import { IconExpandMore } from "@envsemble/envui/icons/ExpandMore";
import { IconFolderZip } from "@envsemble/envui/icons/FolderZip";
import { IconImage } from "@envsemble/envui/icons/Image";
import { IconInfo } from "@envsemble/envui/icons/Info";

// src/ui/ExportMenu.jsx
import { jsx as jsx7 } from "react/jsx-runtime";
function downloadURL(href, filename) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}
function downloadData(data, filename, type = "text/plain;charset=utf-8") {
  const href = URL.createObjectURL(new Blob([data], { type }));
  downloadURL(href, filename);
  setTimeout(() => URL.revokeObjectURL(href), 1e4);
}
function ExportMenu({ items }) {
  return /* @__PURE__ */ jsx7(
    Menu.Root,
    {
      "aria-label": "Export",
      trigger: /* @__PURE__ */ jsx7(Toolbar.Button, { id: "export", label: "Export", icon: /* @__PURE__ */ jsx7(IconDownload, {}) }),
      children: items.map((item) => /* @__PURE__ */ jsx7(
        Menu.Item,
        {
          className: item.key,
          start: item.icon,
          description: item.description,
          onClick: item.onSelect,
          children: item.label
        },
        item.key
      ))
    }
  );
}

// src/ui/Bar.jsx
import { Toolbar as Toolbar2 } from "@envsemble/envui";
import { jsx as jsx8 } from "react/jsx-runtime";
function Bar({ label, className = "", children, ...props }) {
  return /* @__PURE__ */ jsx8(
    Toolbar2.Root,
    {
      "aria-label": label,
      size: "sm",
      tooltipDelay: 0,
      className: `coord-bar${className ? ` ${className}` : ""}`,
      ...props,
      children
    }
  );
}
function BarSurface({ className = "", children, ...props }) {
  return /* @__PURE__ */ jsx8("div", { className: `coord-bar${className ? ` ${className}` : ""}`, ...props, children });
}

// src/ui/ViewMenu.jsx
import { Button, Menu as Menu2, Toolbar as Toolbar3 } from "@envsemble/envui";
import { jsx as jsx9, jsxs as jsxs6 } from "react/jsx-runtime";
function ViewMenu({ items }) {
  const shown2 = items.filter(Boolean);
  if (!shown2.length) return null;
  if (shown2.length === 1 && !shown2[0].onChange) {
    const [item] = shown2;
    return /* @__PURE__ */ jsx9(
      Toolbar3.Item,
      {
        render: /* @__PURE__ */ jsx9(Button, { variant: "ghost", onClick: item.onSelect, children: item.label })
      }
    );
  }
  const checks = shown2.filter((item) => item.onChange);
  const actions = shown2.filter((item) => !item.onChange);
  return /* @__PURE__ */ jsxs6(
    Menu2.Root,
    {
      "aria-label": "View",
      trigger: /* @__PURE__ */ jsx9(
        Toolbar3.Item,
        {
          render: /* @__PURE__ */ jsx9(Button, { variant: "ghost", end: /* @__PURE__ */ jsx9(IconExpandMore, {}), className: "view-menu", children: "View" })
        }
      ),
      children: [
        checks.map((item) => /* @__PURE__ */ jsx9(
          Menu2.CheckboxItem,
          {
            checked: item.checked,
            onCheckedChange: item.onChange,
            children: item.label
          },
          item.key
        )),
        checks.length > 0 && actions.length > 0 && /* @__PURE__ */ jsx9(Menu2.Separator, {}),
        actions.map((item) => /* @__PURE__ */ jsx9(Menu2.Item, { onClick: item.onSelect, children: item.label }, item.key))
      ]
    }
  );
}

// src/ui/ViewSwitcher.jsx
import { SegmentedControl, Select } from "@envsemble/envui";
import { jsx as jsx10 } from "react/jsx-runtime";
function ViewSwitcher({
  items,
  value,
  onChange,
  label = "Diagram view",
  compact = false
}) {
  const choices = items.map((item) => ({ value: item.key, label: item.label }));
  if (compact)
    return /* @__PURE__ */ jsx10(
      Select,
      {
        className: "view-select",
        "aria-label": label,
        items: choices,
        value,
        onValueChange: (next) => next && onChange(next)
      }
    );
  return /* @__PURE__ */ jsx10(
    SegmentedControl,
    {
      className: "view-switcher",
      "aria-label": label,
      items: choices,
      value,
      onValueChange: onChange
    }
  );
}

// src/ui/CoordMark.jsx
import { jsx as jsx11, jsxs as jsxs7 } from "react/jsx-runtime";
function CoordMark({ size = 28, label = "Coord" }) {
  return /* @__PURE__ */ jsxs7(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "-9.21 0 135.947 135.947",
      role: label ? "img" : void 0,
      "aria-label": label || void 0,
      "aria-hidden": label ? void 0 : true,
      children: [
        /* @__PURE__ */ jsx11(
          "path",
          {
            d: "M56.196 135.947 L56.4 78.936 C56.4 77.05 55.462 75.289 53.899 74.236 L0 37.023 L0 95.807 C0 98.364 1.312 100.743 3.475 102.107 Z",
            fill: "#02a878"
          }
        ),
        /* @__PURE__ */ jsx11(
          "path",
          {
            d: "M56.196 135.947 L112.865 103.102 C115.765 101.475 117.55 98.4 117.527 95.076 L117.375 36.802 L89.978 51.879 L90.408 85.909 C90.397 87.625 89.498 89.213 88.032 90.106 L56.291 109.424 Z",
            fill: "#026248"
          }
        ),
        /* @__PURE__ */ jsx11(
          "path",
          {
            d: "M89.978 51.879 L60.941 33.732 C59.552 32.89 57.805 32.911 56.437 33.788 L24.741 54.105 L0 37.023 L55.636 0.902 C57.483 -0.297 59.862 -0.301 61.713 0.893 L117.375 36.802 Z",
            fill: "#58b17e"
          }
        )
      ]
    }
  );
}

// src/viewer/ProvenanceBadge.jsx
import { Badge, Surface, Text as Text2 } from "@envsemble/envui";

// src/viewer/provenance.js
var MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var SOURCE_KINDS = {
  typescript: "TypeScript",
  javascript: "JavaScript",
  java: "Java",
  sqlite: "SQLite",
  d1: "Cloudflare D1",
  postgres: "PostgreSQL",
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  authored: "Authored model"
};
function formatCaptureDate(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}
function sourceKindLabel(kind) {
  if (typeof kind !== "string" || !kind) return "";
  return SOURCE_KINDS[kind.toLowerCase()] || kind.charAt(0).toUpperCase() + kind.slice(1);
}
function baselineSnapshot(document2) {
  const snapshots = Array.isArray(document2.snapshots) ? document2.snapshots : [];
  const own = document2.state === "snapshot" && document2.captureId;
  return snapshots.find((s) => s.id === (own || document2.baselineId)) || (document2.state === "snapshot" ? snapshots[0] : void 0);
}
function captureDetail(snapshot) {
  const capture = snapshot?.capture;
  if (!capture) return "";
  const date = formatCaptureDate(capture.capturedAt);
  return [
    sourceKindLabel(capture.source?.kind),
    capture.source?.identity,
    date && `captured ${date}`,
    capture.coverage?.status && `${capture.coverage.status} coverage`
  ].filter(Boolean).join(" \xB7 ");
}
function describeProvenance(document2) {
  if (!document2 || typeof document2 !== "object")
    return { kind: "unknown", label: "", detail: "", tone: "neutral" };
  let result;
  if (document2.state === "snapshot") {
    const label = document2.profile === "code" ? "Generated from code" : document2.profile === "database" ? "Generated from database" : "Generated snapshot";
    result = {
      kind: "generated",
      label,
      detail: captureDetail(baselineSnapshot(document2)),
      tone: "primary"
    };
  } else if (document2.state === "proposal") {
    const date = formatCaptureDate(
      baselineSnapshot(document2)?.capture?.capturedAt
    );
    result = {
      kind: "proposal",
      label: "Agent proposal",
      detail: date ? `Changes to source captured ${date}` : "",
      tone: "accent"
    };
  } else if (document2.state === "authored") {
    result = {
      kind: "authored",
      label: "Agent-authored",
      detail: document2.profile === "object" ? "Object diagram" : document2.profile === "class" ? "Class diagram" : document2.profile === "database" ? "Entity diagram" : "Structural model",
      tone: "success"
    };
  } else return { kind: "unknown", label: "", detail: "", tone: "neutral" };
  return result;
}

// src/viewer/ProvenanceBadge.jsx
import { jsx as jsx12, jsxs as jsxs8 } from "react/jsx-runtime";
function ProvenanceIcon({ provenance, profile }) {
  if (provenance.kind === "proposal") return /* @__PURE__ */ jsx12(IconDifference, {});
  if (provenance.kind === "authored") return /* @__PURE__ */ jsx12(IconEditNote, {});
  if (profile === "database") return /* @__PURE__ */ jsx12(IconDatabase, {});
  if (profile === "code") return /* @__PURE__ */ jsx12(IconCode, {});
  return /* @__PURE__ */ jsx12(IconDescription, {});
}
function ProvenanceLabel({ document: document2 }) {
  const provenance = describeProvenance(document2);
  if (provenance.kind === "unknown") return null;
  return /* @__PURE__ */ jsx12(
    Badge,
    {
      tone: provenance.tone,
      start: /* @__PURE__ */ jsx12(ProvenanceIcon, { provenance, profile: document2?.profile }),
      children: provenance.label
    }
  );
}
function ProvenanceBadge({ document: document2, className = "" }) {
  const provenance = describeProvenance(document2);
  if (provenance.kind === "unknown") return null;
  return /* @__PURE__ */ jsxs8(
    Surface,
    {
      background: "default",
      radius: "full",
      padding: 1,
      className: `coord-provenance${className ? ` ${className}` : ""}`,
      title: provenance.detail ? `${provenance.label} \xB7 ${provenance.detail}` : provenance.label,
      children: [
        /* @__PURE__ */ jsx12(ProvenanceLabel, { document: document2 }),
        provenance.detail && /* @__PURE__ */ jsx12(Text2, { render: /* @__PURE__ */ jsx12("span", {}), variant: "body-sm", className: "provenance-detail", children: provenance.detail })
      ]
    }
  );
}

// src/viewer/ViewerToolbar.jsx
import { jsx as jsx13, jsxs as jsxs9 } from "react/jsx-runtime";
function exportChoices({ exports, viewKey, theme, diagramURL }) {
  const sourceFile = `${exports.slug}.puml`;
  return [
    {
      key: "svg-download",
      label: "SVG image",
      description: `This view, ${theme} theme`,
      icon: /* @__PURE__ */ jsx13(IconImage, {}),
      onSelect: () => diagramURL && downloadURL(diagramURL, `${exports.slug}-${viewKey}-${theme}.svg`)
    },
    {
      key: "source-download",
      label: "PlantUML",
      description: "The diagram's source",
      icon: /* @__PURE__ */ jsx13(IconCode, {}),
      onSelect: () => downloadData(exports.readText(sourceFile), sourceFile)
    },
    {
      key: "bundle-download",
      label: "Models ZIP",
      description: "Every export, with evidence and validation",
      icon: /* @__PURE__ */ jsx13(IconFolderZip, {}),
      onSelect: () => downloadData(
        exports.bundle,
        `${exports.slug}-models.zip`,
        "application/zip"
      )
    }
  ];
}
var ViewerToolbar = forwardRef2(function ViewerToolbar2({
  model,
  views,
  exports,
  viewKey,
  theme,
  diagramURL,
  scenariosOpen,
  aboutOpen,
  reviewControls,
  provenance,
  hasScenarios = false,
  viewOptions = [],
  density = 0,
  themeToggle = false,
  onView,
  onAbout,
  onScenarios
}, ref) {
  const origin = describeProvenance(provenance);
  const hasTools = views.length > 1 || !!reviewControls || hasScenarios || viewOptions.some(Boolean);
  return /* @__PURE__ */ jsxs9("header", { className: "coord-overlay-top viewer-toolbar", ref, children: [
    /* @__PURE__ */ jsx13("div", { className: "coord-overlay-start", children: /* @__PURE__ */ jsxs9(BarSurface, { className: "coord-bar-identity", children: [
      /* @__PURE__ */ jsx13("span", { className: "brand-mark", children: /* @__PURE__ */ jsx13(CoordMark, { label: "" }) }),
      /* @__PURE__ */ jsx13(Text3, { render: /* @__PURE__ */ jsx13("span", {}), className: "bar-title", title: model.title, children: model.title }),
      origin.kind !== "unknown" && /* @__PURE__ */ jsx13("span", { className: "bar-provenance", title: origin.detail || void 0, children: /* @__PURE__ */ jsx13(ProvenanceLabel, { document: provenance }) })
    ] }) }),
    /* @__PURE__ */ jsxs9("div", { className: "coord-overlay-end", children: [
      hasTools && /* @__PURE__ */ jsxs9(Bar, { label: "Diagram tools", className: "coord-bar-tools", children: [
        views.length > 1 && /* @__PURE__ */ jsx13(
          ViewSwitcher,
          {
            items: views,
            value: viewKey,
            onChange: onView,
            compact: density > 0
          }
        ),
        reviewControls,
        hasScenarios && /* @__PURE__ */ jsx13(
          Toolbar4.Item,
          {
            render: /* @__PURE__ */ jsx13(
              Button2,
              {
                variant: "ghost",
                id: "scenarios-toggle",
                "aria-pressed": scenariosOpen,
                "aria-controls": "side-panel",
                onClick: onScenarios,
                children: "Model guide"
              }
            )
          }
        ),
        /* @__PURE__ */ jsx13(ViewMenu, { items: viewOptions })
      ] }),
      /* @__PURE__ */ jsxs9(Bar, { label: "File", className: "coord-bar-file", children: [
        themeToggle && /* @__PURE__ */ jsx13(Toolbar4.Item, { render: /* @__PURE__ */ jsx13(ThemeToggle, { id: "theme-toggle" }) }),
        /* @__PURE__ */ jsx13(
          ExportMenu,
          {
            items: exportChoices({
              exports,
              viewKey,
              theme,
              diagramURL
            })
          }
        ),
        /* @__PURE__ */ jsx13(
          Toolbar4.Button,
          {
            id: "info",
            label: "About and controls",
            "aria-haspopup": "dialog",
            "aria-expanded": aboutOpen,
            icon: /* @__PURE__ */ jsx13(IconInfo, {}),
            onClick: onAbout
          }
        )
      ] })
    ] })
  ] });
});

// src/viewer/About.jsx
import { Kbd, Column as Column2, Text as Text4 } from "@envsemble/envui";

// src/ui/DownloadLink.jsx
import { Button as Button3 } from "@envsemble/envui";

// src/ui/useBlobURL.js
import { useEffect as useEffect3, useState as useState4 } from "react";
function useBlobURL(data, type = "text/plain;charset=utf-8") {
  const [url, setURL] = useState4(void 0);
  useEffect3(() => {
    const next = URL.createObjectURL(new Blob([data], { type }));
    setURL(next);
    return () => URL.revokeObjectURL(next);
  }, [data, type]);
  return url;
}

// src/ui/DownloadLink.jsx
import { jsx as jsx14 } from "react/jsx-runtime";
function DownloadLink({ data, filename, type, children, ...props }) {
  const href = useBlobURL(data, type);
  return /* @__PURE__ */ jsx14(
    Button3,
    {
      ...props,
      variant: "text",
      start: /* @__PURE__ */ jsx14(IconDownload, {}),
      ...href ? { href, download: filename } : { disabled: true },
      children
    }
  );
}

// src/viewer/About.jsx
import { Fragment as Fragment2, jsx as jsx15, jsxs as jsxs10 } from "react/jsx-runtime";
function About({ model, exports, provenance }) {
  return /* @__PURE__ */ jsxs10(Column2, { gap: 4, className: "coord-portal about-content", children: [
    /* @__PURE__ */ jsx15(ProvenanceBadge, { document: provenance, className: "inline" }),
    /* @__PURE__ */ jsx15(Text4, { emphasis: "muted", children: model.status }),
    /* @__PURE__ */ jsx15("dl", { className: "shortcut-list", children: [
      ["Scroll or pinch", "Zoom"],
      ["Drag", "Pan"],
      [
        /* @__PURE__ */ jsxs10(Fragment2, { children: [
          /* @__PURE__ */ jsx15(Kbd, { children: "+" }),
          " ",
          /* @__PURE__ */ jsx15(Kbd, { children: "\u2212" })
        ] }),
        "Zoom in or out"
      ],
      [/* @__PURE__ */ jsx15(Kbd, { children: "0" }), "Fit the diagram"],
      [/* @__PURE__ */ jsx15(Kbd, { children: "Esc" }), "Clear the selection"]
    ].map(([keys, action], i) => /* @__PURE__ */ jsxs10("div", { className: "shortcut", children: [
      /* @__PURE__ */ jsx15("dt", { children: keys }),
      /* @__PURE__ */ jsx15("dd", { children: action })
    ] }, i)) }),
    /* @__PURE__ */ jsxs10(Column2, { gap: 1, align: "start", children: [
      /* @__PURE__ */ jsx15(
        DownloadLink,
        {
          data: exports.readText(`${exports.slug}-model-notes.txt`),
          filename: `${exports.slug}-model-notes.txt`,
          children: "Source notes"
        }
      ),
      /* @__PURE__ */ jsx15(
        DownloadLink,
        {
          data: exports.readText(`${exports.slug}-validation.json`),
          filename: `${exports.slug}-validation.json`,
          type: "application/json",
          children: "Validation report"
        }
      )
    ] })
  ] });
}

// src/viewer/useArtifactArchive.js
import { useMemo as useMemo3 } from "react";
import { unzipSync, strFromU8 } from "fflate";
function useArtifactArchive(exportData) {
  return useMemo3(() => {
    const bundle = Uint8Array.from(
      atob(exportData.bundle),
      (c) => c.charCodeAt(0)
    );
    const entries = unzipSync(bundle);
    const textCache = /* @__PURE__ */ new Map();
    return {
      slug: exportData.slug,
      bundle,
      readText(name) {
        if (!entries[name]) throw new Error(`Missing export ${name}`);
        if (!textCache.has(name)) textCache.set(name, strFromU8(entries[name]));
        return textCache.get(name);
      }
    };
  }, [exportData]);
}

// src/viewer/zoomStore.js
function createZoomStore() {
  let zoom = 100;
  const listeners = /* @__PURE__ */ new Set();
  return {
    getSnapshot: () => zoom,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(value) {
      if (value === zoom) return;
      zoom = value;
      listeners.forEach((listener) => listener());
    }
  };
}

// src/viewer/reviewedPayload.js
var reviews = /* @__PURE__ */ new WeakMap();
function reviewedPayload(payload) {
  const comparison = payload.comparison;
  const document2 = payload.model.document;
  if (!comparison)
    return { payload, review: null, plain: null, provenanceDocument: document2 };
  let review = reviews.get(comparison);
  if (!review) {
    const capturedAt = document2?.snapshots?.find(
      (s) => s.id === document2.baselineId
    )?.capture?.capturedAt;
    review = { comparison, baselineDate: formatCaptureDate(capturedAt) };
    reviews.set(comparison, review);
  }
  return {
    payload: {
      ...payload,
      ...comparison.changeView || {},
      comparison: void 0
    },
    review,
    plain: { ...payload, comparison: void 0 },
    provenanceDocument: document2
  };
}

// src/viewer/useOverlayInsets.js
import { useCallback as useCallback2 } from "react";
function useOverlayInsets(viewerRef) {
  return useCallback2(
    (canvas) => {
      const viewer = viewerRef.current || canvas?.parentElement;
      if (!viewer) return null;
      const box = viewer.getBoundingClientRect();
      const edge = (selector) => viewer.querySelector(selector)?.getBoundingClientRect();
      const top = edge(":scope > .coord-overlay-top");
      const inspector = edge(":scope > .side-panel.open");
      return {
        top: top ? Math.max(0, top.bottom - box.top) : 0,
        bottom: 0,
        left: 0,
        // A full-width inspector on narrow panels covers the diagram anyway.
        right: inspector && inspector.width < box.width * 0.6 ? Math.max(0, box.right - inspector.left) : 0,
        // Panels that may cover a selected node, in canvas coordinates.
        obstacles: inspector && inspector.width < box.width * 0.6 ? [
          {
            left: inspector.left - box.left,
            top: inspector.top - box.top,
            right: inspector.right - box.left,
            bottom: inspector.bottom - box.top
          }
        ] : []
      };
    },
    [viewerRef]
  );
}

// src/viewer/useToolbarDensity.js
import { useLayoutEffect as useLayoutEffect4, useRef as useRef4, useState as useState5 } from "react";
var MAX_LEVEL = 1;
var HYSTERESIS = 24;
var truncated = (bar) => [...bar.querySelectorAll("*")].some(
  (node) => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1
);
function useToolbarDensity(topRef, resetKey, contentKey) {
  const [level, setLevel] = useState5(0);
  const limits = useRef4([]);
  useLayoutEffect4(() => {
    limits.current = [];
    setLevel(0);
  }, [resetKey]);
  useLayoutEffect4(() => {
    const top = topRef.current;
    if (!top || typeof ResizeObserver !== "function") return;
    const check = () => {
      const width = top.clientWidth;
      const bars = [...top.querySelectorAll(".coord-bar")];
      if (!width || !bars.length) return;
      const row = Math.min(...bars.map((bar) => bar.offsetTop));
      const crowded = bars.some(
        (bar) => bar.offsetTop > row + 4 || bar.scrollWidth > bar.clientWidth + 1
      );
      const cut = bars.some(truncated);
      setLevel((current) => {
        if (current > 0 && width > limits.current[current - 1] + HYSTERESIS)
          return current - 1;
        if ((crowded || cut) && current < MAX_LEVEL) {
          limits.current[current] = width;
          return current + 1;
        }
        return current;
      });
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(top);
    for (const bar of top.querySelectorAll(".coord-bar")) observer.observe(bar);
    return () => observer.disconnect();
  }, [topRef, level, resetKey, contentKey]);
  return level;
}

// src/viewer/useViewerState.jsx
import {
  useCallback as useCallback5,
  useEffect as useEffect4,
  useLayoutEffect as useLayoutEffect5,
  useMemo as useMemo5,
  useRef as useRef5,
  useState as useState9
} from "react";

// src/model/viewerModelIndex.js
function indexViewerModel(model, generalizationGroups = []) {
  const nodes = new Map(model.classes.map((node) => [node.id, node]));
  const names = new Map(model.classes.map((node) => [node.name, node]));
  const edges = new Map([
    ...model.relations.map((edge) => [
      edge.id,
      {
        ...edge,
        type: "association",
        source: nodes.get(edge.sourceId),
        target: nodes.get(edge.targetId)
      }
    ]),
    ...model.generalizations.map((edge) => [
      edge.id,
      {
        ...edge,
        type: "generalization",
        source: nodes.get(edge.specificId),
        target: nodes.get(edge.generalId)
      }
    ])
  ]);
  const sets = new Map((model.partitions || []).map((set) => [set.id, set]));
  const groups = new Map(
    generalizationGroups.map((group) => [
      group.id,
      {
        ...group,
        ...sets.get(group.id),
        evidence: sets.get(group.id)?.evidence || [],
        sources: group.sourceIds.map((id) => nodes.get(id)),
        target: nodes.get(group.target)
      }
    ])
  );
  return {
    nodes,
    names,
    edges,
    groups,
    getElement: (target) => target?.kind === "node" ? nodes.get(target.id) : target?.kind === "group" ? groups.get(target.id) : edges.get(target?.id)
  };
}
function viewForNode(views, currentKey, node) {
  return views.find(
    (view) => view.key === currentKey && view.nodeIds.includes(node.id)
  ) || views.find((view) => view.nodeIds.includes(node.id));
}

// src/model/inspectionTarget.js
function inspectionTarget(model, index2, views, viewKey, id) {
  const node = index2.nodes.get(id) || model.classes.find(
    (c) => [...c.attributes, ...c.methods || []].some((m) => m.id === id)
  );
  if (node) {
    const view2 = viewForNode(views, viewKey, node);
    return view2 ? {
      viewKey: view2.key,
      target: { kind: "node", id: node.id },
      nodeId: node.id,
      ...node.id !== id ? { memberId: id } : {}
    } : null;
  }
  const holds = (v) => v.diagram.edges.some((e) => e.id === id) || v.diagram.generalizationGroups?.some(
    (g) => g.id === id || g.memberIds.includes(id)
  );
  const view = views.find((v) => v.key === viewKey && holds(v)) || views.find(holds);
  if (!view) return null;
  const edge = view.diagram.edges.find((e) => e.id === id);
  return {
    viewKey: view.key,
    target: { kind: index2.edges.has(id) ? "edge" : "group", id },
    ...edge ? { nodeIds: [edge.source, edge.target] } : {}
  };
}

// src/viewer/useHover.js
import { useCallback as useCallback3, useState as useState6 } from "react";
import { flushSync } from "react-dom";
function useHover() {
  const [hovered, setHovered] = useState6(null);
  const hover = useCallback3((target) => {
    flushSync(
      () => setHovered((old) => sameTarget(old, target) ? old : target)
    );
  }, []);
  const clearHover = useCallback3(() => setHovered(null), []);
  return { hovered, hover, clearHover };
}

// src/review/useChangeReview.jsx
import { useCallback as useCallback4, useMemo as useMemo4, useState as useState8 } from "react";
import { Button as Button5, Popover, Text as Text6, Toolbar as Toolbar5 } from "@envsemble/envui";

// src/review/ChangesOverview.jsx
import { memo as memo3, useId as useId2, useState as useState7 } from "react";
import {
  Badge as Badge2,
  Button as Button4,
  Column as Column3,
  Disclosure,
  List,
  Row as Row2,
  Text as Text5
} from "@envsemble/envui";

// src/ui/ToolButton.jsx
import { IconButton, Tooltip as Tooltip2 } from "@envsemble/envui";
import { jsx as jsx16 } from "react/jsx-runtime";
function ToolButton({
  label,
  tooltip = label,
  icon,
  side = "bottom",
  ...props
}) {
  return /* @__PURE__ */ jsx16(Tooltip2, { content: tooltip, side, children: /* @__PURE__ */ jsx16(
    IconButton,
    {
      ...props,
      "aria-label": label,
      icon,
      variant: "ghost",
      size: "sm"
    }
  ) });
}

// src/review/ChangeMark.jsx
import { jsx as jsx17 } from "react/jsx-runtime";
function ChangeMark({ status }) {
  if (!CHANGE_LABELS[status]) return null;
  return /* @__PURE__ */ jsx17("span", { className: "change-mark", "data-change": status, "aria-hidden": "true", children: changeGlyph(status) });
}

// src/review/ChangesOverview.jsx
import { Fragment as Fragment3, jsx as jsx18, jsxs as jsxs11 } from "react/jsx-runtime";
function Summary({ row }) {
  const { summary } = row;
  const note = summary.note && /* @__PURE__ */ jsx18("span", { className: "change-row-note", children: summary.note });
  if (summary.tokens.length)
    return /* @__PURE__ */ jsxs11(Fragment3, { children: [
      /* @__PURE__ */ jsxs11("span", { className: "change-row-summary", children: [
        summary.tokens.map((token, i) => /* @__PURE__ */ jsxs11("span", { className: "change-token", "data-change": token.status, children: [
          /* @__PURE__ */ jsx18("span", { className: "change-token-glyph", "aria-hidden": "true", children: changeGlyph(token.status) }),
          /* @__PURE__ */ jsxs11("span", { className: "visually-hidden", children: [
            CHANGE_LABELS[token.status],
            " "
          ] }),
          token.text
        ] }, i)),
        summary.more > 0 && /* @__PURE__ */ jsxs11("span", { className: "change-token more", children: [
          "+",
          summary.more,
          " more"
        ] })
      ] }),
      note
    ] });
  if (!summary.text && !summary.more) return note || null;
  return /* @__PURE__ */ jsxs11(Fragment3, { children: [
    /* @__PURE__ */ jsxs11("span", { className: "change-row-summary", children: [
      summary.text,
      summary.more > 0 && /* @__PURE__ */ jsxs11("span", { className: "change-token more", children: [
        summary.text ? " " : "",
        "+",
        summary.more,
        " more"
      ] })
    ] }),
    note
  ] });
}
function ChangeRow({ row, active, onSelect, onHover }) {
  const summary = useId2();
  const name = /* @__PURE__ */ jsx18("span", { className: "change-row-name", children: row.name });
  return /* @__PURE__ */ jsx18(
    List.Item,
    {
      className: "change-row-item",
      "data-change": row.status,
      interactive: !!row.target,
      current: !!row.target && active,
      label: /* @__PURE__ */ jsx18("span", { className: "change-row-title", children: row.target ? /* @__PURE__ */ jsx18(
        Button4,
        {
          variant: "text",
          "data-row-target": true,
          className: "change-row",
          "data-key": row.key,
          "aria-describedby": summary,
          onClick: () => onSelect(row),
          onPointerEnter: () => onHover?.(row.target),
          onPointerLeave: () => onHover?.(null),
          onFocus: () => onHover?.(row.target),
          onBlur: () => onHover?.(null),
          children: name
        }
      ) : name }),
      end: row.tag && /* @__PURE__ */ jsx18(Text5, { render: /* @__PURE__ */ jsx18("span", {}), variant: "body-sm", className: "change-row-tag", children: row.tag }),
      children: /* @__PURE__ */ jsx18("span", { id: summary, className: "change-row-text", children: /* @__PURE__ */ jsx18(Summary, { row }) })
    }
  );
}
function RowList({ rows, label, active, onSelect, onHover }) {
  return /* @__PURE__ */ jsx18(List.Root, { density: "xs", className: "change-rows", "aria-label": label, children: rows.map((row) => /* @__PURE__ */ jsx18(
    ChangeRow,
    {
      row,
      active: active === row.key,
      onSelect,
      onHover
    },
    row.key
  )) });
}
function RelationRows({ group, active, onSelect, onHover }) {
  const rows = group.relations;
  const [open, setOpen] = useState7(() => rows.some((r) => r.key === active));
  const list = /* @__PURE__ */ jsx18(
    RowList,
    {
      rows,
      label: `${group.label} relations`,
      active,
      onSelect,
      onHover
    }
  );
  if (rows.length <= 3)
    return /* @__PURE__ */ jsxs11(Fragment3, { children: [
      /* @__PURE__ */ jsx18(Text5, { render: /* @__PURE__ */ jsx18("h4", {}), variant: "body-sm", className: "change-subheading", children: "Relations" }),
      list
    ] });
  return /* @__PURE__ */ jsx18(
    Disclosure,
    {
      className: "change-relations",
      title: `Relations \xB7 ${rows.length}`,
      open,
      onOpenChange: setOpen,
      children: list
    }
  );
}
function shown(item) {
  const own = item.closest("details");
  const fold = item.tagName === "SUMMARY" ? own?.parentElement?.closest("details") : own;
  return !fold || fold.open;
}
function moveFocus(event) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const buttons = [
    ...event.currentTarget.querySelectorAll(".change-row, summary")
  ].filter(shown);
  const at = buttons.indexOf(document.activeElement);
  if (at < 0 && !["Home", "End"].includes(event.key)) return;
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : Math.min(
    buttons.length - 1,
    Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1))
  );
  event.preventDefault();
  buttons[next]?.focus();
}
var ChangesOverview = memo3(function ChangesOverview2({
  rollup,
  baselineDate,
  profile,
  active,
  onSelect,
  onHover
}) {
  const source = profile === "code" ? "the code" : profile === "database" ? "the database" : "the model";
  return /* @__PURE__ */ jsxs11(Column3, { gap: 4, className: "changes-overview", children: [
    /* @__PURE__ */ jsx18(Text5, { variant: "body-sm", children: rollup.total ? `Compared with ${source}${baselineDate ? ` captured ${baselineDate}` : ""}.` : `No changes to ${source}${baselineDate ? ` captured ${baselineDate}` : ""}.` }),
    rollup.conflicts.length > 0 && /* @__PURE__ */ jsxs11("section", { className: "change-group", "data-change": "conflict", children: [
      /* @__PURE__ */ jsxs11(Row2, { gap: 2, align: "center", className: "change-group-heading", children: [
        /* @__PURE__ */ jsx18(Text5, { render: /* @__PURE__ */ jsx18("h3", {}), children: "Conflicts" }),
        /* @__PURE__ */ jsx18(Badge2, { count: rollup.conflicts.length })
      ] }),
      rollup.conflicts.map((conflict) => /* @__PURE__ */ jsx18(
        Disclosure,
        {
          title: conflict.path.join(" / ") || "References",
          children: /* @__PURE__ */ jsx18(Text5, { emphasis: "muted", children: conflict.reason })
        },
        conflict.id
      ))
    ] }),
    /* @__PURE__ */ jsx18("div", { className: "change-groups", onKeyDown: moveFocus, children: rollup.groups.map((group) => /* @__PURE__ */ jsxs11(
      "section",
      {
        className: "change-group",
        "data-change": group.status,
        "aria-label": `${group.label}, ${group.elements.length + group.relations.length}`,
        children: [
          /* @__PURE__ */ jsxs11(Row2, { gap: 2, align: "center", className: "change-group-heading", children: [
            /* @__PURE__ */ jsx18(ChangeMark, { status: group.status }),
            /* @__PURE__ */ jsx18(Text5, { render: /* @__PURE__ */ jsx18("h3", {}), children: group.label }),
            /* @__PURE__ */ jsx18(Badge2, { count: group.elements.length + group.relations.length })
          ] }),
          group.elements.length > 0 && /* @__PURE__ */ jsx18(
            RowList,
            {
              rows: group.elements,
              label: `${group.label} elements`,
              active,
              onSelect,
              onHover
            }
          ),
          group.relations.length > 0 && /* @__PURE__ */ jsx18(
            RelationRows,
            {
              group,
              active,
              onSelect,
              onHover
            }
          )
        ]
      },
      group.status
    )) })
  ] });
});
function ChangeNavigation({ position, total, name, onStep }) {
  if (!total) return null;
  return /* @__PURE__ */ jsxs11("span", { className: "change-stepper", role: "group", "aria-label": "Changes", children: [
    /* @__PURE__ */ jsxs11("span", { className: "change-position", "aria-live": "polite", "aria-atomic": "true", children: [
      position >= 0 && `${position + 1} of ${total}`,
      position >= 0 && name && /* @__PURE__ */ jsxs11("span", { className: "visually-hidden", children: [
        ": ",
        name
      ] })
    ] }),
    /* @__PURE__ */ jsx18(
      ToolButton,
      {
        label: "Previous change",
        icon: /* @__PURE__ */ jsx18(IconChevronLeft, {}),
        "aria-disabled": position === 0 || void 0,
        onClick: () => onStep(-1)
      }
    ),
    /* @__PURE__ */ jsx18(
      ToolButton,
      {
        label: "Next change",
        icon: /* @__PURE__ */ jsx18(IconChevronRight, {}),
        "aria-disabled": position === total - 1 || void 0,
        onClick: () => onStep(1)
      }
    )
  ] });
}

// src/review/useChangeReview.jsx
import { jsx as jsx19, jsxs as jsxs12 } from "react/jsx-runtime";
function summarize2(rollup) {
  const kinds = rollup.groups.map((group) => ({
    status: group.status,
    label: group.label,
    count: group.elements.length + group.relations.length
  })).filter((kind) => kind.count > 0 && CHANGE_LABELS[kind.status]);
  return {
    marks: kinds.map((kind) => /* @__PURE__ */ jsxs12(
      "span",
      {
        className: "change-count",
        "data-change": kind.status,
        children: [
          changeGlyph(kind.status),
          kind.count
        ]
      },
      kind.status
    )),
    words: kinds.map((kind) => `${kind.count} ${kind.label.toLowerCase()}`).join(", ")
  };
}
function useChangeReview({
  review,
  model,
  views,
  selected,
  choose,
  hover
}) {
  const rollup = useMemo4(
    () => review ? cachedRollup(review.comparison, model, views) : null,
    [review, model, views]
  );
  const [fade, setFade] = useState8(true);
  const current = rollup && selected ? rowFor(rollup, selected, model) : null;
  const position = current ? rollup.navigable.indexOf(current) : -1;
  const total = rollup?.navigable.length || 0;
  const open = useCallback4(
    (row) => {
      if (row?.target) choose(row.target.id);
    },
    [choose]
  );
  const step = useCallback4(
    (delta) => {
      if (!rollup) return;
      const next = position < 0 ? delta > 0 ? 0 : total - 1 : position + delta;
      if (next < 0 || next >= total) return;
      open(rollup.navigable[next]);
    },
    [rollup, position, total, open]
  );
  const baselineDate = review?.baselineDate;
  const profile = model.document?.profile;
  const activeKey = current?.key;
  const content = useMemo4(
    () => rollup ? /* @__PURE__ */ jsx19(
      ChangesOverview,
      {
        rollup,
        baselineDate,
        profile,
        active: activeKey,
        onSelect: open,
        onHover: hover
      }
    ) : null,
    [rollup, baselineDate, profile, activeKey, open, hover]
  );
  if (!rollup) return null;
  const navigation = /* @__PURE__ */ jsx19(
    ChangeNavigation,
    {
      position,
      total,
      name: current?.label && current.label !== current.name ? `${current.name}, ${current.label}` : current?.name,
      onStep: step
    }
  );
  return {
    rollup,
    fade,
    position,
    total,
    /** Whether what stays the same fades, and setting it (the View menu's). */
    setFade,
    /**
     * The changes on the band, in brief (+11 ~4 −2); pressed, the list of
     * them in a popover, with stepping through them. The diagram carries the
     * changes in its colours; the list is there when wanted.
     */
    controls: () => {
      if (!rollup.count) return null;
      const summary = summarize2(rollup);
      return /* @__PURE__ */ jsx19(
        Popover,
        {
          "aria-label": "Changes in this proposal",
          side: "bottom",
          align: "end",
          width: "lg",
          trigger: /* @__PURE__ */ jsx19(
            Toolbar5.Item,
            {
              render: /* @__PURE__ */ jsx19(
                Button5,
                {
                  variant: "ghost",
                  className: "changes-summary",
                  "aria-label": `Changes: ${summary.words}`,
                  children: summary.marks
                }
              )
            }
          ),
          children: /* @__PURE__ */ jsxs12("div", { className: "coord-portal changes-popover", children: [
            /* @__PURE__ */ jsxs12("div", { className: "changes-popover-head", children: [
              /* @__PURE__ */ jsx19(
                Text6,
                {
                  render: /* @__PURE__ */ jsx19("h2", {}),
                  variant: "title",
                  className: "changes-popover-title",
                  children: `${rollup.count} ${rollup.count === 1 ? "change" : "changes"}`
                }
              ),
              navigation
            ] }),
            content
          ] })
        }
      );
    }
  };
}

// src/viewer/useViewerState.jsx
function useViewerState({
  model,
  views,
  scenarios,
  review,
  focus,
  identity,
  cameraRef
}) {
  const [viewKey, setViewKey] = useState9(views[0].key);
  const [selected, setSelected] = useState9(null);
  const [focusRequest, setFocusRequest] = useState9(null);
  const [side, setSide] = useState9(null);
  const { hovered, hover, clearHover } = useHover();
  const view = views.find((v) => v.key === viewKey) || views[0];
  const diagram = view.diagram;
  const index2 = useMemo5(
    () => indexViewerModel(model, diagram.generalizationGroups),
    [model, diagram.generalizationGroups]
  );
  const select = useCallback5(
    (target) => {
      clearHover();
      setSelected((old) => sameTarget(old, target) ? old : target);
    },
    [clearHover]
  );
  const choose = useCallback5(
    (id) => {
      const next = inspectionTarget(model, index2, views, viewKey, id);
      if (!next) return;
      setViewKey(next.viewKey);
      select(next.target);
      if (next.nodeId) setFocusRequest({ id: next.nodeId });
      else if (next.nodeIds) setFocusRequest({ ids: next.nodeIds });
    },
    [index2, model, views, viewKey, select]
  );
  const changes = useChangeReview({
    review,
    model,
    views,
    selected,
    choose,
    hover
  });
  const panel = side === "scenarios" && scenarios ? "scenarios" : null;
  const togglePanel = useCallback5(
    (kind) => setSide(panel === kind ? null : kind),
    [panel]
  );
  const closePanel = useCallback5(() => setSide(null), []);
  const changeView = useCallback5(
    (key) => {
      setViewKey(key);
      setFocusRequest(null);
      clearHover();
    },
    [clearHover]
  );
  const lastFocus = useRef5(null);
  useEffect4(() => {
    select(null);
    setViewKey(views[0].key);
    setFocusRequest(null);
    lastFocus.current = null;
  }, [identity, select]);
  useEffect4(() => {
    if (!selected) return;
    const shown2 = selected.kind === "node" ? diagram.nodes.some((n) => n.id === selected.id) : selected.kind === "edge" ? diagram.edges.some((e) => e.id === selected.id) || diagram.generalizationGroups?.some(
      (g) => g.memberIds.includes(selected.id)
    ) : diagram.generalizationGroups?.some((g) => g.id === selected.id);
    if (!index2.getElement(selected) || !shown2) select(null);
  }, [index2, diagram, selected, select]);
  useEffect4(() => {
    if (sameTarget(lastFocus.current, focus)) return;
    lastFocus.current = focus;
    if (!focus) return;
    if (focus.kind === "view" && views.some((v) => v.key === focus.id))
      setViewKey(focus.id);
    else choose(focus.id);
  }, [focus, choose, views]);
  useEffect4(() => {
    const escape = (e) => {
      if (e.key === "Escape" && e.target.closest?.(".viewer")) select(null);
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [select]);
  useLayoutEffect5(() => {
    if (panel && selected?.kind === "node")
      cameraRef.current?.revealNode(selected.id);
  }, [panel]);
  const inspectScenario = useCallback5(
    (id) => {
      if (index2.nodes.has(id)) return choose(id);
      const groupView = views.find(
        (v) => v.diagram.generalizationGroups?.some((g) => g.id === id)
      );
      if (!groupView) return choose(id);
      setViewKey(groupView.key);
      select({ kind: "group", id });
    },
    [index2, views, choose, select]
  );
  return {
    view,
    diagram,
    selected,
    select,
    hovered,
    hover,
    clearHover,
    focusRequest,
    choose,
    changes,
    panel,
    togglePanel,
    closePanel,
    changeView,
    inspectScenario
  };
}

// src/scenarios/ScenarioPanel.jsx
import { useMemo as useMemo6 } from "react";
import {
  Alert,
  Badge as Badge3,
  Button as Button6,
  Column as Column4,
  Disclosure as Disclosure2,
  Text as Text7
} from "@envsemble/envui";
import { Fragment as Fragment4, jsx as jsx20, jsxs as jsxs13 } from "react/jsx-runtime";
function verdict(scenario) {
  const met = scenario.result.expectationMet;
  const expected = scenario.expected === "invalid" ? "Invalid" : "Valid";
  if (met === null)
    return { tone: "neutral", text: `${expected} \xB7 not fully checked` };
  return met ? { tone: "success", text: `${expected} \xB7 as expected` } : { tone: "danger", text: `${expected} expected \xB7 differs` };
}
function Examples({ examples, model, names, onInspect }) {
  const classNames = new Map(model.classes.map((c) => [c.id, c.name]));
  return /* @__PURE__ */ jsx20(Column4, { gap: 5, children: examples.map((scenario) => {
    const { tone, text } = verdict(scenario);
    const labels = new Map(
      scenario.instances.map((i) => [i.id, i.label || i.id])
    );
    return /* @__PURE__ */ jsxs13(Column4, { gap: 2, className: "example", children: [
      /* @__PURE__ */ jsxs13("div", { className: "example-head", children: [
        /* @__PURE__ */ jsx20(
          Text7,
          {
            render: /* @__PURE__ */ jsx20("h3", {}),
            variant: "title",
            className: "coord-section-heading",
            children: scenario.title
          }
        ),
        /* @__PURE__ */ jsx20(Badge3, { tone, children: text })
      ] }),
      scenario.description && /* @__PURE__ */ jsx20(Text7, { children: scenario.description }),
      scenario.result.issues.map((issue, i) => /* @__PURE__ */ jsxs13(Alert, { tone: "warning", children: [
        issue.message,
        issue.elementId && names.has(issue.elementId) && /* @__PURE__ */ jsxs13(Fragment4, { children: [
          " ",
          /* @__PURE__ */ jsx20(
            Button6,
            {
              variant: "text",
              className: "inline-action",
              onClick: () => onInspect(issue.elementId),
              children: names.get(issue.elementId)
            }
          )
        ] })
      ] }, i)),
      /* @__PURE__ */ jsxs13(
        Disclosure2,
        {
          title: `${scenario.instances.length} instances \xB7 ${scenario.links.length} links`,
          children: [
            /* @__PURE__ */ jsx20("ul", { className: "example-list", children: scenario.instances.map((instance) => /* @__PURE__ */ jsxs13("li", { children: [
              /* @__PURE__ */ jsx20("strong", { children: instance.label || instance.id }),
              ": ",
              instance.classIds.map((id) => classNames.get(id) || id).join(", ")
            ] }, instance.id)) }),
            scenario.links.length > 0 && /* @__PURE__ */ jsx20("ul", { className: "example-list", children: scenario.links.map((link, i) => /* @__PURE__ */ jsxs13("li", { children: [
              labels.get(link.sourceId) || link.sourceId,
              " \u2192",
              " ",
              /* @__PURE__ */ jsx20("em", { children: names.get(link.relationId) || link.relationId }),
              " \u2192",
              " ",
              labels.get(link.targetId) || link.targetId
            ] }, i)) }),
            scenario.result.unassessed.map((u, i) => /* @__PURE__ */ jsx20(Text7, { emphasis: "muted", children: u.message }, i))
          ]
        }
      )
    ] }, scenario.id);
  }) });
}
function ScenarioPanel({ model, scenarios = null, onInspect }) {
  const elementNames = useMemo6(
    () => new Map(
      [...model.classes, ...model.relations, ...model.partitions || []].map(
        (e) => [e.originalId || e.id, e.name]
      )
    ),
    [model]
  );
  const examples = scenarios?.scenarios || [];
  if (!examples.length) return null;
  return /* @__PURE__ */ jsx20(Column4, { gap: 6, className: "scenario-panel", children: /* @__PURE__ */ jsxs13(Column4, { render: /* @__PURE__ */ jsx20("section", {}), gap: 3, "aria-label": "Examples", children: [
    /* @__PURE__ */ jsx20(
      Text7,
      {
        render: /* @__PURE__ */ jsx20("h3", {}),
        variant: "body-sm",
        className: "detail-section-title",
        children: "Examples"
      }
    ),
    /* @__PURE__ */ jsx20(
      Examples,
      {
        examples,
        model,
        names: elementNames,
        onInspect
      }
    )
  ] }) });
}

// src/ui/Panel.jsx
import { Surface as Surface2, Text as Text8 } from "@envsemble/envui";
import { jsx as jsx21, jsxs as jsxs14 } from "react/jsx-runtime";
function Panel({
  open,
  onClose,
  label,
  title = label,
  toolbar = null,
  closeLabel = "Close",
  children,
  id = "panel",
  className = "",
  ...props
}) {
  return /* @__PURE__ */ jsx21(
    Surface2,
    {
      render: /* @__PURE__ */ jsx21("aside", {}),
      padding: 0,
      id,
      className: `panel${open ? " open" : ""}${className ? ` ${className}` : ""}`,
      "aria-label": label,
      ...props,
      children: /* @__PURE__ */ jsxs14("div", { className: "panel-scroll", children: [
        /* @__PURE__ */ jsxs14("div", { className: "panel-header", children: [
          /* @__PURE__ */ jsx21(Text8, { render: /* @__PURE__ */ jsx21("h2", {}), variant: "title", className: "panel-title", children: title }),
          toolbar,
          onClose && /* @__PURE__ */ jsx21(
            ToolButton,
            {
              className: "panel-close",
              label: closeLabel,
              icon: /* @__PURE__ */ jsx21(IconClose, {}),
              onClick: onClose
            }
          )
        ] }),
        /* @__PURE__ */ jsx21("div", { className: "panel-content", children })
      ] })
    }
  );
}

// src/viewer/SidePanel.jsx
import { jsx as jsx22 } from "react/jsx-runtime";
function SidePanel({ state, model, scenarios }) {
  const { panel, closePanel, hover, inspectScenario } = state;
  if (panel !== "scenarios") return null;
  return /* @__PURE__ */ jsx22(
    Panel,
    {
      id: "side-panel",
      className: "side-panel",
      open: true,
      title: "Understand the model",
      label: "Model guide",
      closeLabel: "Close the guide",
      onClose: closePanel,
      onPointerLeave: () => hover(null),
      children: /* @__PURE__ */ jsx22(
        ScenarioPanel,
        {
          model,
          scenarios,
          onInspect: inspectScenario
        }
      )
    }
  );
}

// src/viewer/CameraControls.jsx
import { useSyncExternalStore } from "react";
import { Button as Button7, Menu as Menu3, Surface as Surface3 } from "@envsemble/envui";
import { jsx as jsx23, jsxs as jsxs15 } from "react/jsx-runtime";
function ZoomMenu({ zoom, onZoom, onReset, onFit }) {
  return /* @__PURE__ */ jsxs15(
    Menu3.Root,
    {
      "aria-label": "Zoom",
      side: "top",
      align: "end",
      trigger: /* @__PURE__ */ jsxs15(
        Button7,
        {
          variant: "ghost",
          size: "sm",
          id: "zoom-value",
          className: "zoom-readout",
          end: /* @__PURE__ */ jsx23(IconExpandLess, {}),
          "aria-label": `Zoom, ${zoom}%`,
          children: [
            zoom,
            "%"
          ]
        }
      ),
      children: [
        /* @__PURE__ */ jsx23(Menu3.Item, { shortcut: "+", closeOnClick: false, onClick: () => onZoom(1.25), children: "Zoom in" }),
        /* @__PURE__ */ jsx23(
          Menu3.Item,
          {
            shortcut: "\u2212",
            closeOnClick: false,
            onClick: () => onZoom(1 / 1.25),
            children: "Zoom out"
          }
        ),
        /* @__PURE__ */ jsx23(Menu3.Item, { onClick: onReset, children: "Zoom to 100%" }),
        onFit && /* @__PURE__ */ jsx23(Menu3.Item, { shortcut: "0", onClick: onFit, children: "Zoom to fit" })
      ]
    }
  );
}
function ObservedZoomMenu({ store, ...props }) {
  const zoom = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot
  );
  return /* @__PURE__ */ jsx23(ZoomMenu, { zoom, ...props });
}
function CameraControls({
  zoom,
  zoomStore,
  onZoom,
  onReset,
  onFit,
  className = ""
}) {
  const props = { onZoom, onReset, onFit };
  return /* @__PURE__ */ jsx23(
    Surface3,
    {
      radius: "sm",
      padding: 1,
      className: `coord-zoom camera-controls${className ? ` ${className}` : ""}`,
      children: zoomStore ? /* @__PURE__ */ jsx23(ObservedZoomMenu, { store: zoomStore, ...props }) : /* @__PURE__ */ jsx23(ZoomMenu, { zoom, ...props })
    }
  );
}

// src/viewer/DiagramViewer.jsx
import { jsx as jsx24, jsxs as jsxs16 } from "react/jsx-runtime";
function DiagramViewer(props) {
  const { payload, review, plain, provenanceDocument } = reviewedPayload(props);
  if (!payload.views.length)
    return /* @__PURE__ */ jsxs16("main", { className: "viewer-error", children: [
      /* @__PURE__ */ jsx24(ProvenanceBadge, { document: provenanceDocument, className: "inline" }),
      /* @__PURE__ */ jsx24(
        EmptyState,
        {
          headingLevel: 1,
          title: payload.model.title,
          description: "No entities in this model."
        }
      )
    ] });
  return /* @__PURE__ */ jsx24(
    ViewerContent,
    {
      ...payload,
      focus: props.focus,
      review,
      plain,
      provenanceDocument
    }
  );
}
function useOptionalThemePreference() {
  try {
    return useThemePreference();
  } catch {
    return null;
  }
}
function ViewerContent({ plain = null, ...changeView }) {
  const [changesShown, setChangesShown] = useState10(true);
  const plainly = plain && !changesShown;
  const {
    model,
    views,
    exports: exportData,
    scenarios = null,
    focus = null,
    review = null,
    provenanceDocument
  } = plainly ? {
    ...plain,
    focus: changeView.focus,
    provenanceDocument: changeView.provenanceDocument
  } : changeView;
  const exports = useArtifactArchive(exportData);
  const preference = useOptionalThemePreference();
  const ambientTheme = useTheme();
  const theme = preference?.theme || ambientTheme;
  const [aboutOpen, setAboutOpen] = useState10(false);
  const zoomStore = useMemo7(createZoomStore, []);
  const cameraRef = useRef6(null);
  const viewerRef = useRef6(null), toolbarRef = useRef6(null);
  const fitInsets = useOverlayInsets(viewerRef);
  const density = useToolbarDensity(
    toolbarRef,
    `${model.id}:${views.map((v) => v.key).join()}:${!!plain}:${changesShown}`
  );
  const state = useViewerState({
    model,
    views,
    scenarios,
    review,
    focus,
    identity: changeView.model.id,
    cameraRef
  });
  const { view, diagram, changes, panel } = state;
  const { diagramURL, backgroundURL } = useSVGExport(
    exports.readText(`${exports.slug}-${view.key}.svg`),
    theme,
    viewerRef,
    !!changes?.fade
  );
  return /* @__PURE__ */ jsxs16(
    "div",
    {
      ref: viewerRef,
      className: `viewer${panel ? " with-panel" : ""}${changes?.fade ? " fade-unchanged" : ""}`,
      children: [
        /* @__PURE__ */ jsx24(
          ViewerToolbar,
          {
            ref: toolbarRef,
            density,
            reviewControls: changes?.controls(),
            viewOptions: [
              plain && {
                key: "changes",
                label: "Show changes",
                checked: changesShown,
                onChange: setChangesShown
              },
              changes && {
                key: "fade",
                label: "Fade what stays the same",
                checked: changes.fade,
                onChange: changes.setFade
              }
            ],
            provenance: provenanceDocument,
            hasScenarios: !!scenarios,
            scenariosOpen: panel === "scenarios",
            ...{
              model,
              views,
              exports,
              theme,
              diagramURL
            },
            viewKey: view.key,
            aboutOpen,
            onView: state.changeView,
            themeToggle: !!preference,
            onScenarios: () => state.togglePanel("scenarios"),
            onAbout: () => setAboutOpen(true)
          }
        ),
        /* @__PURE__ */ jsx24(
          CameraControls,
          {
            className: "coord-overlay-zoom",
            zoomStore,
            onZoom: (factor) => cameraRef.current.zoomBy(factor),
            onReset: () => cameraRef.current.reset(),
            onFit: () => cameraRef.current.fit()
          }
        ),
        /* @__PURE__ */ jsx24(
          DiagramCanvas,
          {
            ref: cameraRef,
            diagram,
            selected: state.selected,
            hovered: state.hovered,
            focusRequest: state.focusRequest,
            backgroundURL,
            fitInsets,
            onSelect: state.select,
            onZoom: zoomStore.set,
            onHover: state.hover,
            onClearHover: state.clearHover
          }
        ),
        /* @__PURE__ */ jsx24(SidePanel, { state, model, scenarios }),
        /* @__PURE__ */ jsx24(
          Dialog,
          {
            open: aboutOpen,
            onOpenChange: setAboutOpen,
            title: model.title,
            description: "About this diagram and its controls",
            children: /* @__PURE__ */ jsx24(
              About,
              {
                model,
                exports,
                provenance: provenanceDocument
              }
            )
          }
        )
      ]
    }
  );
}

// src/viewer/DiagramPanel.jsx
import { memo as memo4, useMemo as useMemo9, useRef as useRef8, useState as useState12 } from "react";
import { Button as Button8, Theme, Toolbar as Toolbar6 } from "@envsemble/envui";

// src/viewer/useArrangement.js
import { useCallback as useCallback6, useEffect as useEffect5, useMemo as useMemo8, useRef as useRef7, useState as useState11 } from "react";

// src/canvas/router.mjs
var SEGMENT = 100;
var CROSSING = 400;
var SHARED = 100;
var CAREFUL = 30;
var BUFFER = 8;
var SPACING = 12;
var avoid = null;
var loading = null;
function loadRouter(wasm) {
  if (avoid) return Promise.resolve(avoid);
  loading ?? (loading = import("libavoid-js").then(async ({ AvoidLib }) => {
    await AvoidLib.load(wasm);
    avoid = AvoidLib.getInstance();
    return avoid;
  }).catch((error) => {
    loading = null;
    throw error;
  }));
  return loading;
}
var routerReady = () => avoid !== null;
var directions = (A) => [
  A.ConnDirFlag.ConnDirRight,
  A.ConnDirFlag.ConnDirDown,
  A.ConnDirFlag.ConnDirLeft,
  A.ConnDirFlag.ConnDirUp
];
function routeAll({ boxes, connectors, junctions = [], quick = false }) {
  if (!avoid || !connectors.length) return avoid ? [] : null;
  const A = avoid;
  const router = new A.Router(A.RouterFlag.OrthogonalRouting);
  try {
    const P = A.RoutingParameter, O = A.RoutingOption;
    const careful = !quick && connectors.length <= CAREFUL;
    router.setRoutingParameter(P.segmentPenalty, SEGMENT);
    router.setRoutingParameter(P.crossingPenalty, careful ? CROSSING : 0);
    router.setRoutingParameter(P.fixedSharedPathPenalty, careful ? SHARED : 0);
    router.setRoutingParameter(P.shapeBufferDistance, BUFFER);
    router.setRoutingParameter(P.idealNudgingDistance, SPACING);
    router.setRoutingOption(O.nudgeOrthogonalSegmentsConnectedToShapes, false);
    router.setRoutingOption(O.nudgeOrthogonalTouchingColinearSegments, true);
    router.setRoutingOption(O.performUnifyingNudgingPreprocessingStep, false);
    const shapes = boxes.map(
      (b) => router.addShape({ x: b.x, y: b.y, width: b.width, height: b.height })
    );
    const joints = junctions.map((p) => {
      const junction = router.addJunction({ x: p.x, y: p.y });
      junction.setPositionFixed(true);
      return junction;
    });
    const dir = directions(A);
    const classes = /* @__PURE__ */ new Map();
    const endOf = (end) => {
      if (end.junction !== void 0) return { junction: joints[end.junction] };
      let pin = classes.get(end.key);
      if (!pin) {
        pin = classes.size + 1;
        classes.set(end.key, pin);
        const b = boxes[end.box];
        for (const place of end.pins)
          shapes[end.box].addPin({
            classId: pin,
            x: place.x - b.x,
            y: place.y - b.y,
            proportional: false,
            directions: dir[place.side]
          });
      }
      return { shape: shapes[end.box], pin };
    };
    const lines = connectors.map(
      (c) => router.addConnector(endOf(c.from), endOf(c.to))
    );
    router.processTransaction();
    return lines.map((line) => {
      const points = line.displayRoute().map((p) => ({ x: p.x, y: p.y }));
      const upright = points.every(
        (p, i) => i === 0 || Math.abs(p.x - points[i - 1].x) < 0.01 || Math.abs(p.y - points[i - 1].y) < 0.01
      );
      return upright && points.length >= 2 ? points : null;
    });
  } catch {
    return null;
  } finally {
    router.delete();
  }
}

// src/canvas/arrange.mjs
var MARGIN = 12;
var PAD = 12;
var SLOT = 32;
var END_GAP = 16;
var ROW_REACH = [0, -END_GAP, END_GAP];
var ROW_FAR = [-2 * END_GAP, 2 * END_GAP, -3 * END_GAP, 3 * END_GAP];
var JUNCTION = 28;
var PADDING = 28;
var PLACE_GAP = 40;
var PACKAGE_MARGIN = 16;
var PACKAGE_HEADER = 22;
var RANK = 0.1;
var DX = [1, 0, -1, 0];
var DY = [0, 1, 0, -1];
var round = (n) => Number(n.toFixed(2));
var clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
var centreOf = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
var pointBox = (p) => ({ x: p.x, y: p.y, width: 0, height: 0 });
function parsePath(d) {
  const n = (d.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g) || []).map(Number);
  const points = [];
  for (let i = 0; i + 1 < n.length; i += 2)
    points.push({ x: n[i], y: n[i + 1] });
  return points;
}
var pathOf = (points) => points.map((p, i) => (i ? "L" : "M") + round(p.x) + " " + round(p.y)).join(" ");
function simplify(points) {
  const out = [];
  const same2 = (a, b) => Math.abs(a - b) < 0.01;
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && same2(last.x, p.x) && same2(last.y, p.y)) continue;
    const before = out[out.length - 2];
    if (before && (same2(before.x, last.x) && same2(last.x, p.x) || same2(before.y, last.y) && same2(last.y, p.y))) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}
function segmentsOf(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) out.push([points[i - 1], points[i]]);
  return out;
}
function crosses(a, b, box, inset) {
  const left = box.x + inset, right = box.x + box.width - inset, top = box.y + inset, bottom = box.y + box.height - inset;
  if (left >= right || top >= bottom) return false;
  return Math.max(a.x, b.x) > left && Math.min(a.x, b.x) < right && Math.max(a.y, b.y) > top && Math.min(a.y, b.y) < bottom;
}
function hits(points, boxes, skip) {
  for (let i = 1; i < points.length; i++)
    for (const box of boxes)
      if (!skip?.has(box.id) && crosses(points[i - 1], points[i], box, 1))
        return true;
  return false;
}
function overlapping(a, b, gap = 0) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}
function rectTouchesSegment(r, a, b, gap) {
  return Math.max(a.x, b.x) > r.x - gap && Math.min(a.x, b.x) < r.x + r.width + gap && Math.max(a.y, b.y) > r.y - gap && Math.min(a.y, b.y) < r.y + r.height + gap;
}
var alongY = (side) => side % 2 === 0;
function sideRange(box, side) {
  return alongY(side) ? [box.y, box.y + box.height] : [box.x, box.x + box.width];
}
function portPoint(box, side, t) {
  if (side === 0) return { x: box.x + box.width, y: t };
  if (side === 1) return { x: t, y: box.y + box.height };
  if (side === 2) return { x: box.x, y: t };
  return { x: t, y: box.y };
}
function facing(box, other) {
  const gapX = Math.max(
    other.x - (box.x + box.width),
    box.x - (other.x + other.width)
  );
  const gapY = Math.max(
    other.y - (box.y + box.height),
    box.y - (other.y + other.height)
  );
  const a = centreOf(box), b = centreOf(other);
  if (gapX >= gapY) return b.x >= a.x ? 0 : 2;
  return b.y >= a.y ? 1 : 3;
}
function sideOf(box, p) {
  for (let side = 0; side < 4; side++) {
    const t = alongY(side) ? p.y : p.x;
    const q = portPoint(box, side, t);
    const [lo, hi] = sideRange(box, side);
    if (Math.abs(q.x - p.x) < 1.5 && Math.abs(q.y - p.y) < 1.5 && t >= lo - 1 && t <= hi + 1)
      return side;
  }
  return -1;
}
function sideSpan(box, side) {
  const [lo, hi] = sideRange(box, side);
  const inset = Math.min(16, (hi - lo) / 4);
  return [lo + inset, hi - inset];
}
function padOf(box, side, boxes) {
  let room = Infinity;
  for (const o of boxes) {
    if (o.id === box.id) continue;
    if (alongY(side)) {
      if (o.y >= box.y + box.height + MARGIN || o.y + o.height <= box.y - MARGIN)
        continue;
      const d = side === 0 ? o.x - (box.x + box.width) : box.x - (o.x + o.width);
      if (d >= 0) room = Math.min(room, d);
    } else {
      if (o.x >= box.x + box.width + MARGIN || o.x + o.width <= box.x - MARGIN)
        continue;
      const d = side === 1 ? o.y - (box.y + box.height) : box.y - (o.y + o.height);
      if (d >= 0) room = Math.min(room, d);
    }
  }
  return round(clamp(room / 2 - BUFFER - 2, 0, PAD));
}
var JOG = 10;
function straighten(points, boxes, others) {
  const p = points.map((q) => ({ ...q }));
  const clear = (a, b) => !boxes.some((box) => crosses(a, b, box, -2)) && !others.some(([c, d]) => alongside(a, b, c, d));
  for (let i = 1; i + 2 < p.length; i++) {
    const a = p[i], b = p[i + 1];
    const upright = Math.abs(a.x - b.x) < 0.01;
    const length = upright ? Math.abs(a.y - b.y) : Math.abs(a.x - b.x);
    if (length < 0.01 || length >= JOG) continue;
    const axis = upright ? "y" : "x";
    for (const [from, to, at] of [
      [i - 1, i, b[axis]],
      [i + 1, i + 2, a[axis]]
    ]) {
      if (from < 1 || to > p.length - 2) continue;
      const moved = [
        p[from - 1],
        { ...p[from], [axis]: at },
        { ...p[to], [axis]: at },
        p[to + 1]
      ];
      if (!moved.every((q, k) => k === 0 || clear(moved[k - 1], q))) continue;
      p[from][axis] = at;
      p[to][axis] = at;
      return straighten(simplify(p), boxes, others);
    }
  }
  return p;
}
function alongside(a, b, c, d) {
  const flat = Math.abs(a.y - b.y) < 0.01, other = Math.abs(c.y - d.y) < 0.01;
  if (flat !== other) return false;
  const [u, v] = flat ? ["x", "y"] : ["y", "x"];
  const overlap = Math.min(Math.max(a[u], b[u]), Math.max(c[u], d[u])) - Math.max(Math.min(a[u], b[u]), Math.min(c[u], d[u]));
  return overlap > 4 && Math.abs(a[v] - c[v]) < 8;
}
function elbow(from, to) {
  if (alongY(from.side ?? 0))
    return simplify([
      from,
      { x: (from.x + to.x) / 2, y: from.y },
      { x: (from.x + to.x) / 2, y: to.y },
      to
    ]);
  return simplify([
    from,
    { x: from.x, y: (from.y + to.y) / 2 },
    { x: to.x, y: (from.y + to.y) / 2 },
    to
  ]);
}
function regionAround(points, boxes, pad) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of [...points.map(pointBox), ...boxes]) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.width);
    y1 = Math.max(y1, b.y + b.height);
  }
  return {
    x0: round(x0 - pad),
    y0: round(y0 - pad),
    x1: round(x1 + pad),
    y1: round(y1 + pad)
  };
}
function selfLoop(box, k, boxes) {
  const a = Math.min(16 + 12 * k, box.width / 2, box.height / 2);
  const r = 20 + 10 * k;
  const loopAt = (corner) => {
    const sx = corner === 0 || corner === 1 ? 1 : -1;
    const sy = corner === 1 || corner === 2 ? 1 : -1;
    const kx = sx > 0 ? box.x + box.width : box.x;
    const ky = sy > 0 ? box.y + box.height : box.y;
    const points = [
      { x: kx, y: ky - sy * a },
      { x: kx + sx * r, y: ky - sy * a },
      { x: kx + sx * r, y: ky + sy * r },
      { x: kx - sx * a, y: ky + sy * r },
      { x: kx - sx * a, y: ky }
    ].map((p) => ({ x: round(p.x), y: round(p.y) }));
    return { points, sides: [sx > 0 ? 0 : 2, sy > 0 ? 1 : 3] };
  };
  for (const corner of [0, 1, 3, 2]) {
    const loop = loopAt(corner);
    const area = regionAround(loop.points, [], MARGIN);
    const clear = !boxes.some(
      (o) => o.id !== box.id && overlapping(
        {
          x: area.x0,
          y: area.y0,
          width: area.x1 - area.x0,
          height: area.y1 - area.y0
        },
        o
      )
    );
    if (clear) return loop;
  }
  return loopAt(0);
}
function nameCandidates(label, routes) {
  const segments = routes.flatMap(segmentsOf).map(([a, b]) => ({
    a,
    b,
    length: Math.abs(b.x - a.x) + Math.abs(b.y - a.y)
  })).filter((s) => s.length > 0).sort((s, t) => t.length - s.length);
  const out = [];
  for (const { a, b, length } of segments) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const ux = Math.sign(b.x - a.x), uy = Math.sign(b.y - a.y);
    for (let n = 0; n < 41; n++) {
      const offset = n === 0 ? 0 : (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 8;
      if (Math.abs(offset) > length / 2) break;
      const x = mid.x + ux * offset, y = mid.y + uy * offset;
      if (uy === 0)
        out.push(
          { x: x - label.width / 2, y: y - label.height - 4 },
          { x: x - label.width / 2, y: y + 4 }
        );
      else
        out.push(
          { x: x + 6, y: y - label.height / 2 },
          { x: x - label.width - 6, y: y - label.height / 2 }
        );
    }
  }
  return out;
}
function endCandidates(label, points) {
  const endpoint = points[0];
  const candidates = [];
  for (const x of [endpoint.x + 4, endpoint.x - label.width - 4])
    for (const y of [endpoint.y + 4, endpoint.y - label.height - 4])
      candidates.push({ x, y, score: label.width / 2 + label.height / 2 + 24 });
  let traveled = 0;
  for (let i = 1; i < points.length && traveled < 260; i++) {
    const a = points[i - 1], b = points[i], dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y), length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    for (let d = 10; d < Math.min(length, 260 - traveled); d += 8) {
      const x = a.x + dx * d, y = a.y + dy * d;
      if (dx) {
        const left = dx > 0 ? x : x - label.width;
        candidates.push(
          { x: left, y: y - label.height - 3, score: traveled + d + 4 },
          { x: left, y: y + 3, score: traveled + d + 6 }
        );
      } else
        candidates.push(
          { x: x + 4, y: y - label.height / 2, score: traveled + d + 12 },
          {
            x: x - label.width - 4,
            y: y - label.height / 2,
            score: traveled + d + 14
          }
        );
    }
    traveled += length;
  }
  return candidates.filter(
    (c) => Math.abs(c.x + label.width / 2 - endpoint.x) + Math.abs(c.y + label.height / 2 - endpoint.y) <= 80
  ).sort((a, b) => a.score - b.score);
}
function placeLabels(tasks, boxes, fixedLabels, allSegments) {
  const occupied = [...boxes, ...fixedLabels];
  for (const names of [true, false])
    for (const task of tasks) {
      const own = task.routes.flatMap(segmentsOf);
      for (const label of task.labels) {
        if (label.kind === "name" !== names) continue;
        const candidates = names ? nameCandidates(label, task.nameRoutes) : endCandidates(
          label,
          label.kind === "target" ? task.routes[0].slice().reverse() : task.routes[0]
        );
        const fits = (c, tier) => {
          const r = {
            x: c.x,
            y: c.y,
            width: label.width,
            height: label.height
          };
          const others = tier < 3 ? occupied : boxes;
          if (others.some((o) => overlapping(r, o, 2))) return false;
          if (tier < 2 && own.some(([a, b]) => rectTouchesSegment(r, a, b, 1)))
            return false;
          if (tier < 1 && allSegments.some(([a, b]) => rectTouchesSegment(r, a, b, 1)))
            return false;
          return true;
        };
        let chosen = null, lowest = Infinity;
        for (let rank = 0; rank < candidates.length; rank++) {
          if (rank * RANK >= lowest) break;
          const c = candidates[rank];
          const r = {
            x: c.x,
            y: c.y,
            width: label.width,
            height: label.height
          };
          if (boxes.some((o) => overlapping(r, o, 2))) continue;
          let cost = rank * RANK;
          for (const o of occupied) if (overlapping(r, o, 2)) cost += 400;
          for (const [a, b] of allSegments)
            if (rectTouchesSegment(r, a, b, 1)) cost += 120;
          for (const [a, b] of own)
            if (rectTouchesSegment(r, a, b, 1)) cost += 60;
          if (cost < lowest) {
            lowest = cost;
            chosen = c;
          }
        }
        if (!chosen)
          for (let tier = 0; tier < 4 && !chosen; tier++)
            chosen = candidates.find((c) => fits(c, tier)) || null;
        chosen || (chosen = candidates[0] || { x: label.x, y: label.y });
        label.x = round(chosen.x);
        label.y = round(chosen.y);
        occupied.push(label);
      }
    }
}
function placeMissing(scene, target) {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const neighbours = new Map(scene.nodes.map((n) => [n.id, /* @__PURE__ */ new Set()]));
  const link = (a, b) => {
    if (a === b || !neighbours.has(a) || !neighbours.has(b)) return;
    neighbours.get(a).add(b);
    neighbours.get(b).add(a);
  };
  for (const e of scene.edges) link(e.source, e.target);
  for (const g of scene.generalizationGroups || [])
    for (const id of g.sourceIds) link(id, g.target);
  const boxAt = (id, [x, y]) => ({
    x,
    y,
    width: byId.get(id).width,
    height: byId.get(id).height
  });
  const placed = [...target].map(([id, p]) => boxAt(id, p));
  const free = (b) => !placed.some((o) => overlapping(b, o, PLACE_GAP - 0.01));
  const right = Math.max(
    PADDING - PLACE_GAP,
    ...placed.map((b) => b.x + b.width)
  );
  let columnY = placed.length ? Math.min(...placed.map((b) => b.y)) : PADDING;
  const columnX = right + PLACE_GAP;
  const pending = scene.nodes.filter((n) => !target.has(n.id));
  while (pending.length) {
    let progressed = false;
    for (let i = 0; i < pending.length; i++) {
      const node2 = pending[i];
      const near = [...neighbours.get(node2.id)].filter((id) => target.has(id));
      if (!near.length) continue;
      const centres = near.map((id) => centreOf(boxAt(id, target.get(id))));
      const cx = centres.reduce((s, c) => s + c.x, 0) / centres.length;
      const cy = centres.reduce((s, c) => s + c.y, 0) / centres.length;
      const want = { x: cx - node2.width / 2, y: cy - node2.height / 2 };
      let spot = null;
      for (let r = 0; r < 400 && !spot; r++) {
        let best = Infinity;
        const ring = r ? Array.from({ length: 2 * r + 1 }, (_, k) => k - r).flatMap((k) => [
          [k, -r],
          [k, r],
          [-r, k],
          [r, k]
        ]) : [[0, 0]];
        for (const [i2, j2] of ring) {
          const b = {
            x: want.x + i2 * 20,
            y: want.y + j2 * 20,
            width: node2.width,
            height: node2.height
          };
          const d = Math.hypot(b.x - want.x, b.y - want.y);
          if (d < best && free(b)) {
            best = d;
            spot = [round(b.x), round(b.y)];
          }
        }
      }
      target.set(node2.id, spot || [round(want.x), round(want.y)]);
      placed.push(boxAt(node2.id, target.get(node2.id)));
      pending.splice(i--, 1);
      progressed = true;
    }
    if (progressed) continue;
    const node = pending.shift();
    let y = columnY;
    while (!free({ x: columnX, y, width: node.width, height: node.height }))
      y += 20;
    target.set(node.id, [round(columnX), round(y)]);
    placed.push(boxAt(node.id, target.get(node.id)));
    columnY = y + node.height + PLACE_GAP;
  }
}
function positionsOf(scene) {
  return Object.fromEntries(scene.nodes.map((n) => [n.id, [n.x, n.y]]));
}
function arrangeScene(scene, positions = {}, options = {}) {
  positions = positions || {};
  if (options.place && !Object.keys(positions).length) return scene;
  const target = /* @__PURE__ */ new Map();
  for (const n of scene.nodes) {
    const p = positions[n.id];
    if (p) target.set(n.id, Array.isArray(p) ? p : [p.x, p.y]);
    else if (!options.place) target.set(n.id, [n.x, n.y]);
  }
  if (options.place) placeMissing(scene, target);
  const moved = /* @__PURE__ */ new Set();
  const nodes = scene.nodes.map((n) => {
    const [x, y] = target.get(n.id);
    if (Math.abs(x - n.x) < 5e-3 && Math.abs(y - n.y) < 5e-3) return n;
    moved.add(n.id);
    return { ...n, x: round(x), y: round(y) };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const boxes = nodes;
  const groups = scene.generalizationGroups || [];
  const membership = /* @__PURE__ */ new Map();
  for (const g of groups)
    for (const id of g.memberIds) {
      if (!membership.has(id)) membership.set(id, []);
      membership.get(id).push({ group: g, index: membership.get(id).length });
    }
  const edgesById = new Map(scene.edges.map((e) => [e.id, e]));
  const partial = options.quick || options.keep;
  const plain = [];
  const followers = [];
  for (const edge of scene.edges) {
    if (membership.has(edge.id)) continue;
    if (edge.follows && edgesById.has(edge.follows.id)) {
      followers.push(edge);
      continue;
    }
    const ok = byId.has(edge.source) && byId.has(edge.target);
    const points = edge.paths?.length ? parsePath(edge.paths[0]) : [];
    const reroute = ok && (!partial || options.rerouteAll || options.reroute?.(edge) || moved.has(edge.source) || moved.has(edge.target) || points.length < 2 || hits(points, boxes, /* @__PURE__ */ new Set([edge.source, edge.target])));
    plain.push({ edge, points, reroute });
  }
  const trees = groups.map((group) => {
    const members = group.memberIds.map((id) => {
      const edge = edgesById.get(id);
      const index3 = membership.get(id).find((m) => m.group === group).index;
      const d = edge?.branchPaths?.[index3];
      return { id, edge, index: index3, points: d ? parsePath(d) : [] };
    });
    const trunk = group.paths?.length ? parsePath(group.paths[0]) : [];
    const ok = byId.has(group.target) && members.every((m) => m.edge && byId.has(m.edge.source));
    const reroute = ok && (!partial || options.rerouteAll || moved.has(group.target) || members.some((m) => moved.has(m.edge.source)) || trunk.length < 2 || hits(trunk, boxes, /* @__PURE__ */ new Set([group.target])) || members.some(
      (m) => m.points.length < 2 || hits(m.points, boxes, /* @__PURE__ */ new Set([m.edge.source]))
    ));
    return { group, members, trunk, reroute };
  });
  const sides = /* @__PURE__ */ new Map();
  const addEnd = (box, side, item) => {
    const key = box.id + "\0" + side;
    if (!sides.has(key)) sides.set(key, { box, side, items: [] });
    sides.get(key).items.push(item);
  };
  const fixEnd = (id, p) => {
    const box = byId.get(id);
    if (!box || !p) return;
    const side = sideOf(box, p);
    if (side >= 0) addEnd(box, side, { pref: alongY(side) ? p.y : p.x });
  };
  for (const r of plain)
    if (!r.reroute && r.points.length) {
      fixEnd(r.edge.source, r.points[0]);
      fixEnd(r.edge.target, r.points[r.points.length - 1]);
    }
  for (const t of trees)
    if (!t.reroute) {
      fixEnd(t.group.target, t.trunk[t.trunk.length - 1]);
      for (const m of t.members) if (m.edge) fixEnd(m.edge.source, m.points[0]);
    }
  const loopCount = /* @__PURE__ */ new Map();
  for (const r of plain)
    if (r.reroute && r.edge.source === r.edge.target) {
      const box = byId.get(r.edge.source);
      const k = loopCount.get(box.id) || 0;
      loopCount.set(box.id, k + 1);
      const loop = selfLoop(box, k, boxes);
      r.route = loop.points;
      fixEnd(box.id, loop.points[0]);
      fixEnd(box.id, loop.points[loop.points.length - 1]);
    }
  for (const t of trees)
    if (t.reroute) {
      const box = byId.get(t.group.target);
      const sources = t.members.map((m) => centreOf(byId.get(m.edge.source)));
      const centroid = {
        x: sources.reduce((s, c) => s + c.x, 0) / sources.length,
        y: sources.reduce((s, c) => s + c.y, 0) / sources.length
      };
      const side = facing(box, pointBox(centroid));
      const [lo, hi] = sideRange(box, side);
      const middle = (lo + hi) / 2;
      const along = round(
        clamp(
          alongY(side) ? centroid.y : centroid.x,
          middle - (hi - lo) / 6,
          middle + (hi - lo) / 6
        )
      );
      const port = portPoint(box, side, along);
      const junction = {
        x: round(port.x + DX[side] * JUNCTION),
        y: round(port.y + DY[side] * JUNCTION)
      };
      t.trunk = [junction, port];
      addEnd(box, side, { pref: along });
    }
  const index2 = new Map(boxes.map((b, i) => [b.id, i]));
  const pads = boxes.map(
    (b) => [0, 1, 2, 3].map((side) => padOf(b, side, boxes))
  );
  const shapes = boxes.map((b, i) => {
    const [e, s, w, n] = pads[i];
    return {
      x: b.x - w,
      y: b.y - n,
      width: b.width + w + e,
      height: b.height + n + s
    };
  });
  const offers = /* @__PURE__ */ new Map();
  const offer = (box, memberId) => {
    const row = memberId ? rowOffset(box, memberId) : null;
    const key = box.id + "\0" + (row === null ? "" : memberId);
    if (!offers.has(key)) offers.set(key, { box, key, row, count: 0 });
    const o = offers.get(key);
    o.count += 1;
    return o;
  };
  const offered = /* @__PURE__ */ new Map();
  const near = (box, side, along) => [
    ...sides.get(box.id + "\0" + side)?.items.map((item) => item.pref) || [],
    ...offered.get(box.id + "\0" + side) || []
  ].some((at) => Math.abs(at - along) < END_GAP - 1);
  const placesOf = (o) => {
    const { box } = o;
    const places = [];
    const add = (side, along, own = false) => {
      const [lo, hi] = sideSpan(box, side);
      along = round(own ? clamp(along, lo, hi) : along);
      if (along < lo || along > hi || !own && near(box, side, along)) return;
      if (places.some((p) => p.side === side && p.along === along)) return;
      places.push({ side, along });
    };
    if (o.row !== null) {
      const reach = o.count > 4 ? ROW_REACH.concat(ROW_FAR) : ROW_REACH;
      for (const side of [0, 2])
        for (const k of reach) add(side, box.y + o.row + k, k === 0);
    } else
      for (let slot = SLOT; places.length < o.count * 2 && slot >= 4; slot /= 2)
        for (const side of [0, 1, 2, 3]) {
          const [lo, hi] = sideSpan(box, side);
          const n = Math.floor((hi - lo) / 2 / slot);
          for (let k = 0; k <= n; k++) {
            add(side, (lo + hi) / 2 + k * slot);
            if (k) add(side, (lo + hi) / 2 - k * slot);
          }
        }
    for (const p of places) {
      const key = box.id + "\0" + p.side;
      if (!offered.has(key)) offered.set(key, []);
      offered.get(key).push(p.along);
    }
    const i = index2.get(box.id);
    return places.map((p) => {
      const port = portPoint(box, p.side, p.along);
      const pad = pads[i][p.side];
      return {
        ...p,
        port,
        x: round(port.x + DX[p.side] * pad),
        y: round(port.y + DY[p.side] * pad)
      };
    });
  };
  for (const r of plain)
    if (r.reroute && !r.route)
      r.ends = [
        offer(byId.get(r.edge.source), r.edge.sourceMember),
        offer(byId.get(r.edge.target), r.edge.targetMember)
      ];
  for (const t of trees)
    if (t.reroute)
      for (const m of t.members) m.end = offer(byId.get(m.edge.source), null);
  const ordered = [...offers.values()].sort(
    (a, b) => (a.row === null) - (b.row === null)
  );
  for (const o of ordered)
    if (o.row !== null) {
      for (const side of [0, 2]) {
        const key = o.box.id + "\0" + side;
        if (!offered.has(key)) offered.set(key, []);
        offered.get(key).push(round(o.box.y + o.row));
      }
    }
  for (const o of ordered) o.places = placesOf(o);
  const endOf = (o) => ({
    box: index2.get(o.box.id),
    key: o.key,
    pins: o.places
  });
  const portAt = (o, p) => o.places.find((q) => Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) < 0.5)?.port;
  const facingPlace = (o, other) => {
    const side = o.row === null ? facing(o.box, other) : centreOf(other).x >= centreOf(o.box).x ? 0 : 2;
    return o.places.find((p) => p.side === side) || o.places[0] || {
      side,
      ...portPoint(
        o.box,
        side,
        alongY(side) ? centreOf(o.box).y : centreOf(o.box).x
      ),
      port: portPoint(
        o.box,
        side,
        alongY(side) ? centreOf(o.box).y : centreOf(o.box).x
      )
    };
  };
  const jobs = [];
  for (const r of plain)
    if (r.reroute && !r.route) {
      const [a, b] = r.ends;
      jobs.push({
        from: endOf(a),
        to: endOf(b),
        done: (points) => {
          const start = points && portAt(a, points[0]), end = points && portAt(b, points.at(-1));
          if (start && end) r.route = simplify([start, ...points, end]);
          else {
            const p = facingPlace(a, b.box), q = facingPlace(b, a.box);
            r.route = simplify([p.port, ...elbow(p, q), q.port]);
          }
        }
      });
    }
  const junctions = [];
  for (const t of trees)
    if (t.reroute) {
      const junction = junctions.push(t.trunk[0]) - 1;
      for (const m of t.members) {
        const a = m.end;
        jobs.push({
          from: endOf(a),
          to: { junction },
          done: (points) => {
            const start = points && portAt(a, points[0]);
            if (start) m.points = simplify([start, ...points]);
            else {
              const p = facingPlace(a, pointBox(t.trunk[0]));
              m.points = simplify([p.port, ...elbow(p, t.trunk[0])]);
            }
          }
        });
      }
    }
  const routes = routeAll({
    boxes: shapes,
    connectors: jobs,
    junctions,
    quick: options.quick
  });
  if (routes) {
    const segments = routes.map((points) => points ? segmentsOf(points) : []);
    routes.forEach((points, k) => {
      if (!points) return;
      routes[k] = straighten(
        points,
        boxes,
        segments.filter((_, j) => j !== k).flat()
      );
      segments[k] = segmentsOf(routes[k]);
    });
  }
  jobs.forEach((job, k) => job.done(routes?.[k] ?? null));
  const drawn2 = [
    ...plain.map((r) => ({ points: r.route || r.points })),
    ...trees.flatMap((t) => [
      { points: t.trunk },
      ...t.members.map((m) => ({ points: m.points }))
    ])
  ];
  const tasks = [];
  const fixedLabels = [];
  const newLabels = /* @__PURE__ */ new Map();
  const relabel = (owner, labels, routes2, nameRoutes) => {
    const copies = labels.map((l) => ({ ...l }));
    newLabels.set(owner, copies);
    tasks.push({ labels: copies, routes: routes2, nameRoutes });
  };
  for (const r of plain) {
    const labels = r.edge.labels || [];
    if (!labels.length) continue;
    const route = r.route || r.points;
    if (r.route || route.length >= 2 && labels.some((l) => boxes.some((b) => overlapping(l, b, 0))))
      relabel(r.edge, labels, [route], [route]);
    else fixedLabels.push(...labels);
  }
  for (const t of trees) {
    const labels = t.group.labels || [];
    if (!labels.length) continue;
    const routes2 = [t.trunk, ...t.members.map((m) => m.points)];
    if (t.reroute || t.trunk.length >= 2 && labels.some((l) => boxes.some((b) => overlapping(l, b, 0))))
      relabel(t.group, labels, [t.trunk], routes2);
    else fixedLabels.push(...labels);
  }
  const allSegments = drawn2.flatMap((d) => segmentsOf(d.points));
  placeLabels(tasks, boxes, fixedLabels, allSegments);
  const changed = /* @__PURE__ */ new Map();
  for (const r of plain)
    if (r.route || newLabels.has(r.edge))
      changed.set(r.edge.id, {
        ...r.edge,
        ...r.route ? { paths: [pathOf(r.route)] } : {},
        labels: newLabels.get(r.edge) || r.edge.labels
      });
  const plainById = new Map(plain.map((r) => [r.edge.id, r]));
  for (const edge of followers) {
    const led = plainById.get(edge.follows.id);
    const route = led && (led.route || led.points);
    if (!route?.length) continue;
    changed.set(edge.id, {
      ...edge,
      paths: [pathOf(edge.follows.reversed ? [...route].reverse() : route)]
    });
  }
  const newGroups = trees.map((t) => {
    if (!t.reroute && !newLabels.has(t.group)) return t.group;
    if (t.reroute)
      for (const m of t.members) {
        const edge = changed.get(m.id) || m.edge;
        const paths = [...edge.paths];
        const branchPaths = [...edge.branchPaths || []];
        paths[m.index] = pathOf([...m.points, ...t.trunk.slice(1)]);
        branchPaths[m.index] = pathOf(m.points);
        changed.set(m.id, { ...edge, paths, branchPaths });
      }
    return {
      ...t.group,
      ...t.reroute ? { paths: [pathOf(t.trunk)] } : {},
      labels: newLabels.get(t.group) || t.group.labels
    };
  });
  let edges = scene.edges.map((e) => changed.get(e.id) || e);
  let outGroups = newGroups;
  let outNodes = nodes;
  const placedNodes = new Map(nodes.map((n) => [n.id, n]));
  let packages = (scene.packages || []).map((p) => {
    const own = (p.members || []).map((id) => placedNodes.get(id)).filter(Boolean);
    if (!own.length) return p;
    const px0 = Math.min(...own.map((n) => n.x)) - PACKAGE_MARGIN, py0 = Math.min(...own.map((n) => n.y)) - PACKAGE_MARGIN - PACKAGE_HEADER, px1 = Math.max(...own.map((n) => n.x + n.width)) + PACKAGE_MARGIN, py1 = Math.max(...own.map((n) => n.y + n.height)) + PACKAGE_MARGIN;
    return {
      ...p,
      x: round(px0),
      y: round(py0),
      width: round(px1 - px0),
      height: round(py1 - py0)
    };
  });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (x, y, w = 0, h = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  };
  for (const n of nodes) take(n.x, n.y, n.width, n.height);
  for (const p of packages) take(p.x, p.y, p.width, p.height);
  for (const item of [...edges, ...outGroups]) {
    for (const d of item.paths || [])
      for (const p of parsePath(d)) take(p.x, p.y);
    for (const l of item.labels || []) take(l.x, l.y, l.width, l.height);
  }
  if (x0 === Infinity) x0 = y0 = x1 = y1 = PADDING;
  const dx = x0 < PADDING ? round(PADDING - x0) : 0;
  const dy = y0 < PADDING ? round(PADDING - y0) : 0;
  if (dx || dy) {
    const movePath = (d) => pathOf(parsePath(d).map((p) => ({ x: p.x + dx, y: p.y + dy })));
    const moveLabel = (l) => ({ ...l, x: round(l.x + dx), y: round(l.y + dy) });
    const moveItem = (item) => ({
      ...item,
      ...item.paths ? { paths: item.paths.map(movePath) } : {},
      ...item.branchPaths ? { branchPaths: item.branchPaths.map(movePath) } : {},
      ...item.labels ? { labels: item.labels.map(moveLabel) } : {}
    });
    outNodes = nodes.map((n) => ({
      ...n,
      x: round(n.x + dx),
      y: round(n.y + dy)
    }));
    edges = edges.map(moveItem);
    outGroups = outGroups.map(moveItem);
    packages = packages.map((p) => ({
      ...p,
      x: round(p.x + dx),
      y: round(p.y + dy)
    }));
  }
  return {
    ...scene,
    nodes: outNodes,
    edges,
    ...scene.generalizationGroups ? { generalizationGroups: outGroups } : {},
    ...scene.packages ? { packages } : {},
    width: round(x1 + dx + PADDING),
    height: round(y1 + dy + PADDING),
    offset: { x: dx, y: dy }
  };
}

// src/viewer/useArrangement.js
var EDGE = 28;
var PACKAGE_MARGIN2 = 16;
var PACKAGE_HEADER2 = 22;
var same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var tenth = (n) => Math.round(n * 10) / 10;
var rounded = (positions) => Object.fromEntries(
  Object.entries(positions).map(([id, [x, y]]) => [id, [tenth(x), tenth(y)]])
);
function useArrangement(base, arrangement, onArrange) {
  const [positions, setPositions] = useState11(arrangement ?? null);
  const lastSaved = useRef7(arrangement ?? null);
  useEffect5(() => {
    if (same(lastSaved.current, arrangement ?? null)) return;
    lastSaved.current = arrangement ?? null;
    setPositions(arrangement ?? null);
  }, [arrangement]);
  const [ready, setReady] = useState11(routerReady);
  const wanted = Boolean(onArrange || arrangement);
  useEffect5(() => {
    if (ready || !wanted) return;
    let live = true;
    loadRouter().then(
      () => live && setReady(true),
      () => {
      }
    );
    return () => {
      live = false;
    };
  }, [ready, wanted]);
  const scene = useMemo8(
    () => positions ? arrangeScene(base, positions, { place: true }) : base,
    [base, positions, ready]
  );
  const dragging = useRef7(null);
  const [drag, setDrag] = useState11(null);
  const shown2 = useMemo8(
    // While it moves, routes keep off each other by cost alone (quick);
    // when it is let go they are routed in full.
    () => drag?.at ? arrangeScene(scene, { [drag.id]: drag.at }, { quick: true }) : scene,
    [scene, drag]
  );
  const latest = useRef7({ scene, positions });
  latest.current = { scene, positions };
  const save = useCallback6(
    (next) => {
      const value = next && rounded(next);
      lastSaved.current = value;
      setPositions(value);
      onArrange?.(value);
    },
    [onArrange]
  );
  const elementDrag = useMemo8(
    () => onArrange ? {
      start(target, point) {
        const id = target?.closest?.("[data-node-id]")?.dataset.nodeId;
        const node = latest.current.scene.nodes.find((n) => n.id === id);
        if (!node) return false;
        const packaged = (latest.current.scene.packages || []).some(
          (p) => p.members?.includes(id)
        );
        dragging.current = {
          id,
          grab: [point.x - node.x, point.y - node.y],
          least: packaged ? [
            EDGE + PACKAGE_MARGIN2,
            EDGE + PACKAGE_MARGIN2 + PACKAGE_HEADER2
          ] : [EDGE, EDGE],
          at: null
        };
        setDrag(dragging.current);
        return true;
      },
      move(point) {
        const current = dragging.current;
        if (!current) return;
        dragging.current = {
          ...current,
          at: [
            Math.max(current.least[0], point.x - current.grab[0]),
            Math.max(current.least[1], point.y - current.grab[1])
          ]
        };
        setDrag(dragging.current);
      },
      end(moved) {
        const current = dragging.current;
        dragging.current = null;
        setDrag(null);
        if (!moved || !current?.at) return;
        const { scene: scene2, positions: positions2 } = latest.current;
        const placed = arrangeScene(scene2, { [current.id]: current.at });
        save({ ...positions2 || {}, ...positionsOf(placed) });
      }
    } : null,
    [onArrange, save]
  );
  const reset = useCallback6(() => save(null), [save]);
  return { diagram: shown2, elementDrag, arranged: !!positions, reset };
}

// src/viewer/DiagramPanel.jsx
import { jsx as jsx25, jsxs as jsxs17 } from "react/jsx-runtime";
var overlayClass = "coord-overlay-top";
function Sections({ children }) {
  return /* @__PURE__ */ jsx25(BarSurface, { className: "coord-bar-sections coord-overlay-sections", children });
}
var DiagramPanel = memo4(function DiagramPanel2(props) {
  const { payload, review, plain } = reviewedPayload(props.payload);
  if (!payload.views.length) {
    const theme = props.theme || "dark";
    return /* @__PURE__ */ jsx25(
      Theme,
      {
        theme,
        className: "coord-panel coord-empty",
        "data-theme": theme,
        children: /* @__PURE__ */ jsxs17("div", { className: "viewer", children: [
          (props.leading || props.sections) && /* @__PURE__ */ jsxs17("div", { className: overlayClass, children: [
            /* @__PURE__ */ jsx25("div", { className: "coord-overlay-start", children: props.sections && /* @__PURE__ */ jsx25(Sections, { children: props.sections }) }),
            props.leading && /* @__PURE__ */ jsx25("div", { className: "coord-overlay-end", children: /* @__PURE__ */ jsx25(Bar, { label: "Diagram tools", className: "coord-bar-tools", children: /* @__PURE__ */ jsx25("div", { className: "bar-leading", children: props.leading }) }) })
          ] }),
          /* @__PURE__ */ jsx25(
            EmptyState,
            {
              className: "coord-empty-message",
              title: payload.model.title,
              description: "No entities in this model."
            }
          )
        ] })
      }
    );
  }
  return /* @__PURE__ */ jsx25(
    DiagramPanelContent,
    {
      ...props,
      payload,
      review,
      plain,
      identity: props.payload.family || payload.model.id
    }
  );
});
function DiagramPanelContent({
  payload: changeView,
  theme = "dark",
  focus = null,
  leading,
  sections,
  review: changeReview = null,
  plain = null,
  identity,
  arrangement = null,
  onArrange,
  versions = null
}) {
  const [changesShown, setChangesShown] = useState12(true);
  const plainly = plain && !changesShown;
  const payload = plainly ? plain : changeView;
  const review = plainly ? null : changeReview;
  const { model, views, scenarios = null } = payload;
  const camera = useRef8(null), zoomStore = useMemo9(createZoomStore, []);
  const viewerRef = useRef8(null), topRef = useRef8(null);
  const fitInsets = useOverlayInsets(viewerRef);
  const state = useViewerState({
    model,
    views,
    scenarios,
    review,
    focus,
    identity,
    cameraRef: camera
  });
  const { view, changes, panel } = state;
  const arranged = useArrangement(view.diagram, arrangement, onArrange);
  const density = useToolbarDensity(
    topRef,
    identity,
    `${views.map((v) => v.key).join()}:${!!plain}:${changesShown}`
  );
  const showViews = views.length > 1;
  const resettable = !!onArrange && arranged.arranged;
  const showVersions = versions?.items?.length > 1;
  const hasTools = !!leading || showViews || showVersions || !!plain || resettable || !!scenarios;
  return /* @__PURE__ */ jsx25(Theme, { theme, className: "coord-panel", "data-theme": theme, children: /* @__PURE__ */ jsxs17(
    "div",
    {
      ref: viewerRef,
      className: `viewer${panel ? " with-panel" : ""}${changes?.fade ? " fade-unchanged" : ""}`,
      children: [
        /* @__PURE__ */ jsxs17("div", { className: overlayClass, ref: topRef, children: [
          /* @__PURE__ */ jsx25("div", { className: "coord-overlay-start", children: sections && /* @__PURE__ */ jsx25(Sections, { children: sections }) }),
          hasTools && /* @__PURE__ */ jsx25("div", { className: "coord-overlay-end", children: /* @__PURE__ */ jsxs17(Bar, { label: "Diagram tools", className: "coord-bar-tools", children: [
            leading && /* @__PURE__ */ jsx25("div", { className: "bar-leading", children: leading }),
            showVersions && /* @__PURE__ */ jsx25(
              ViewSwitcher,
              {
                label: "Version",
                items: versions.items,
                compact: density > 0 || versions.items.length > 4,
                value: versions.value,
                onChange: versions.onChange
              }
            ),
            showViews && /* @__PURE__ */ jsx25(
              ViewSwitcher,
              {
                items: views,
                compact: density > 0,
                value: view.key,
                onChange: state.changeView
              }
            ),
            changes?.controls(),
            scenarios && /* @__PURE__ */ jsx25(
              Toolbar6.Item,
              {
                render: /* @__PURE__ */ jsx25(
                  Button8,
                  {
                    variant: "ghost",
                    "aria-pressed": panel === "scenarios",
                    "aria-controls": "side-panel",
                    onClick: () => state.togglePanel("scenarios"),
                    children: "Model guide"
                  }
                )
              }
            ),
            /* @__PURE__ */ jsx25(
              ViewMenu,
              {
                items: [
                  plain && {
                    key: "changes",
                    label: "Show changes",
                    checked: changesShown,
                    onChange: setChangesShown
                  },
                  changes && {
                    key: "fade",
                    label: "Fade what stays the same",
                    checked: changes.fade,
                    onChange: changes.setFade
                  },
                  resettable && {
                    key: "reset",
                    label: "Reset layout",
                    onSelect: arranged.reset
                  }
                ]
              }
            )
          ] }) })
        ] }),
        /* @__PURE__ */ jsx25(
          CameraControls,
          {
            className: "coord-overlay-zoom",
            zoomStore,
            onZoom: (factor) => camera.current?.zoomBy(factor),
            onReset: () => camera.current?.reset(),
            onFit: () => camera.current?.fit()
          }
        ),
        /* @__PURE__ */ jsx25(
          DiagramCanvas,
          {
            ref: camera,
            diagram: arranged.diagram,
            elementDrag: arranged.elementDrag,
            selected: state.selected,
            hovered: state.hovered,
            focusRequest: state.focusRequest,
            fitInsets,
            onSelect: state.select,
            onZoom: zoomStore.set,
            onHover: state.hover,
            onClearHover: state.clearHover
          }
        ),
        /* @__PURE__ */ jsx25(SidePanel, { state, model, scenarios })
      ]
    }
  ) });
}

// src/viewer/ViewerErrorBoundary.jsx
import { Component } from "react";
import { Alert as Alert2, Button as Button9 } from "@envsemble/envui";
import { jsx as jsx26 } from "react/jsx-runtime";
var ViewerErrorBoundary = class extends Component {
  constructor() {
    super(...arguments);
    __publicField(this, "state", { failed: false });
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(previous) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey)
      this.setState({ failed: false });
  }
  render() {
    if (this.state.failed)
      return /* @__PURE__ */ jsx26("main", { className: "viewer-error", children: /* @__PURE__ */ jsx26(
        Alert2,
        {
          tone: "danger",
          announce: true,
          title: "The model could not be displayed",
          actions: /* @__PURE__ */ jsx26(Button9, { variant: "secondary", onClick: () => location.reload(), children: "Reload" }),
          children: "Rebuild the viewer from the model and check its validation report."
        }
      ) });
    return this.props.children;
  }
};
export {
  CoordMark,
  DiagramCanvas,
  DiagramPanel,
  DiagramViewer,
  ProvenanceBadge,
  ScenarioPanel,
  UMLDiagram,
  UMLGeneralizationGroup,
  UMLNode,
  UMLRelation,
  ViewerErrorBoundary,
  CameraControls as ZoomControl,
  changeCount,
  describeProvenance,
  formatCaptureDate
};
//# sourceMappingURL=react.mjs.map
