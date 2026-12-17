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
  const unlined = /* @__PURE__ */ new Map();
  for (const node of diagram.nodes)
    for (const base of node.bases || []) {
      append(unlined, node.id, base);
      append(unlined, base, node.id);
    }
  for (const group of diagram.generalizationGroups || []) {
    groups.set(group.id, group);
    for (const id of group.memberIds) append(groupsByEdge, id, group.id);
  }
  const index2 = { nodes, edges, incident, unlined, groups, groupsByEdge };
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
    for (const id of index2.unlined.get(target.id) || [])
      if (index2.nodes.has(id)) nodes.add(id);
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
var BARE_HEIGHT = 52;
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
var CHANGE_TAGS = { added: "New", modified: "Changed", removed: "Removed" };
function changeTag(node) {
  const text = CHANGE_TAGS[node.changeStatus];
  if (!text) return null;
  const width = text.length * 6.2 + 14;
  return { text, x: node.width - width, y: -21, width, height: 18 };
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
  if (node.stereotype === "package") return "package";
  if (node.stereotype === "object") return null;
  if (node.isAbstract) return "abstract";
  return null;
}
function kindOf(node) {
  if (node.stereotype === "table") return "table";
  if (node.stereotype === "interface") return "interface";
  if (node.stereotype === "enum") return "enum";
  if (node.stereotype === "object") return "object";
  if (node.stereotype === "package") return "package";
  if (node.isAbstract) return "abstract";
  return "class";
}
function attributeRow(member, table) {
  const key = !table ? null : member.primaryKeyOrder ? "PK" : member.foreignKey ? "FK" : null;
  return {
    id: member.id,
    kind: "attribute",
    name: member.slot ? member.name : member.name,
    type: member.slot ? `= ${member.type}` : shortType(member.type) + (!table && member.multiplicity && member.multiplicity !== "1" ? ` [${member.multiplicity}]` : ""),
    key,
    optional: table ? !!member.nullable : false,
    changeStatus: member.changeStatus,
    description: member.description,
    full: member.slot ? `${member.name} = ${member.type}` : member.type ? `${member.name} : ${member.type}${member.multiplicity ? ` [${member.multiplicity}]` : ""}` : member.name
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
    node.subtypes ? `base of ${node.subtypes}` : null
  ].filter(Boolean).join(" \xB7 ");
}
function nodeAnatomy(node, options = {}) {
  const table = node.stereotype === "table";
  const label = kindLabel(node);
  const caption = captionOf(node);
  const header = label || caption ? HEADER_WITH_KIND : HEADER;
  const attributes = (node.attributes || []).map((m) => attributeRow(m, table));
  const methods = node.methods || [];
  let rows = [...attributes];
  if (rows.length > MAX_ROWS) {
    const changed = (r) => r.changeStatus && r.changeStatus !== "unchanged";
    const linked = new Set(node.linked || []);
    const keep = new Set(
      rows.filter((r) => r.key || changed(r) || linked.has(r.id)).map((r) => r.id)
    );
    for (const r of rows) {
      if (keep.size >= MAX_ROWS - 1) break;
      keep.add(r.id);
    }
    const hidden = rows.length - keep.size;
    rows = options.expanded ? [
      ...rows.filter((r) => keep.has(r.id)),
      ...rows.filter((r) => !keep.has(r.id))
    ] : rows.filter((r) => keep.has(r.id));
    if (hidden > 0 && !options.expanded)
      rows.push({
        id: `${node.id}:more`,
        kind: "more",
        name: `${hidden} more ${table ? "columns" : "members"}`,
        type: ""
      });
  }
  const methodRows = options.foldMethods && !options.expanded ? methods.some((m) => m.changeStatus && m.changeStatus !== "unchanged") ? methods.filter((m) => m.changeStatus && m.changeStatus !== "unchanged").map(methodRow) : [] : methods.map(methodRow);
  const foldedMethods = options.foldMethods && !options.expanded ? methods.length - methodRows.length : 0;
  if (foldedMethods > 0)
    methodRows.push({
      id: `${node.id}:operations`,
      kind: "more",
      name: `${foldedMethods} method${foldedMethods === 1 ? "" : "s"}`,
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
  const height = bodyRows ? header + bodyRows * ROW + sections.length * BODY_PAD * 2 : Math.max(header, BARE_HEIGHT);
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
    header: bodyRows ? header : height,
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
var FAR_SIZES = [22, 20, 18, 16, 14];
var FAR_FIT = 0.9;
function nameBreaks(name) {
  const breaks = [];
  for (let i = 1; i < name.length; i++) {
    const a = name[i - 1], b = name[i];
    if (a === "_" || a === "." || a === " " || a === "-") breaks.push(i);
    else if (a >= "a" && a <= "z" && b >= "A" && b <= "Z") breaks.push(i);
  }
  return breaks;
}
var farHeight = (count, size) => count * size * 1.2 + 8;
function farLines(name, width, size, height = Infinity) {
  const room = width - PAD_X * 2;
  if (textWidth(name, size, true) <= room) return [name];
  if (farHeight(2, size) > height) return null;
  let best = null;
  for (const at of nameBreaks(name)) {
    const lines = [name.slice(0, at), name.slice(at)];
    const widest = Math.max(...lines.map((l) => textWidth(l, size, true)));
    if (widest <= room && (!best || widest < best.widest))
      best = { widest, lines };
  }
  return best?.lines || null;
}
function farSize(nodes) {
  for (const size of FAR_SIZES) {
    const fit = nodes.filter(
      (n) => farLines(n.name, n.width, size, n.height)
    ).length;
    if (fit >= nodes.length * FAR_FIT) return size;
  }
  return FAR_SIZES.at(-1);
}
var FAR_LEAST = 12;
function farLabel(name, width, size, height) {
  for (let at = size; at >= Math.min(size, FAR_LEAST); at -= 1) {
    const lines = farLines(name, width, at, height);
    if (lines) return { size: at, lines };
  }
  return { size, lines: [fitText(name, width - PAD_X * 2, size, true)] };
}
var farHeader = (far, header, height) => Math.min(height, Math.max(header, farHeight(far.lines.length, far.size) + 6));

// src/canvas/UMLNode.jsx
import { jsx, jsxs } from "react/jsx-runtime";
var CHANGE_COLORS = {
  added: "var(--change-added,#1a7f37)",
  modified: "var(--change-modified,#9a6700)",
  removed: "var(--change-removed,#cf222e)"
};
var MEMBER_GLYPHS = { added: "+", modified: "~", removed: "\u2212" };
var isChanged = (status) => !!CHANGE_COLORS[status];
var KIND_FILL = {
  class: "var(--kind-class,#e3efe6)",
  abstract: "var(--kind-abstract,#eef0e4)",
  interface: "var(--kind-interface,#ece4f2)",
  enum: "var(--kind-enum,#f6eccd)",
  table: "var(--kind-table,#dcefee)",
  object: "var(--kind-object,#f4e3e1)",
  package: "var(--kind-package,#eceef0)"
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
        "data-expand": "",
        x: PAD_X + gutter,
        y: baseline,
        fontSize: ROW_SIZE - 1,
        fill: "var(--diagram-link,#0969da)",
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
function UMLNode({
  node,
  focus,
  selected,
  handlers,
  idPrefix = "",
  farSize: farSize2 = 18,
  expanded = false,
  focusable = true
}) {
  const target = { kind: "node", id: node.id };
  const box = nodeAnatomy(node, {
    foldMethods: node.foldMethods,
    width: node.width,
    expanded
  });
  const height = expanded ? Math.max(node.height, box.height) : node.height;
  const change = isChanged(node.changeStatus) ? node.changeStatus : null;
  const tag = change && changeTag(node);
  const headerFill = KIND_FILL[box.kind] || KIND_FILL.class;
  const header = box.sections.length ? Math.min(box.header, height) : height;
  const radius = 6;
  const far = farLabel(node.name, node.width, farSize2, height);
  const farTop = farHeader(far, header, height);
  const headerShape = (h) => h >= height ? `M0 ${radius} a${radius} ${radius} 0 0 1 ${radius} -${radius} H${node.width - radius} a${radius} ${radius} 0 0 1 ${radius} ${radius} V${height - radius} a${radius} ${radius} 0 0 1 -${radius} ${radius} H${radius} a${radius} ${radius} 0 0 1 -${radius} -${radius} Z` : `M0 ${h} V${radius} a${radius} ${radius} 0 0 1 ${radius} -${radius} H${node.width - radius} a${radius} ${radius} 0 0 1 ${radius} ${radius} V${h} Z`;
  let y = header;
  return /* @__PURE__ */ jsxs(
    "g",
    {
      id: `${idPrefix}node-${node.id}`,
      className: `${elementClass("node", node.id, focus, selected)}${change ? " changed" : ""}${expanded ? " expanded" : ""}`,
      "data-name": node.name,
      "data-node-id": node.id,
      "data-kind": box.kind,
      "data-element-kind": "node",
      "data-element-id": node.id,
      "data-change": node.changeStatus,
      "aria-label": tag ? `${node.name}, ${tag.text.toLowerCase()}` : node.name,
      "aria-pressed": handlers ? sameTarget(target, selected) : void 0,
      transform: `translate(${node.x} ${node.y})`,
      ...interactionProps(target, handlers, focusable),
      children: [
        /* @__PURE__ */ jsx(Tooltip, { text: node.description }),
        change && /* @__PURE__ */ jsx(
          "rect",
          {
            className: "node-ring",
            x: "-5",
            y: "-5",
            width: node.width + 10,
            height: height + 10,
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
            height,
            rx: radius,
            fill: "var(--surface,#ffffff)"
          }
        ),
        /* @__PURE__ */ jsx("path", { className: "node-header", d: headerShape(header), fill: headerFill }),
        /* @__PURE__ */ jsx(
          "path",
          {
            className: "node-header node-far",
            display: "none",
            d: headerShape(farTop),
            fill: headerFill
          }
        ),
        /* @__PURE__ */ jsx(
          "rect",
          {
            className: "node-outline",
            width: node.width,
            height,
            rx: radius,
            fill: "none",
            stroke: change ? CHANGE_COLORS[change] : "var(--diagram-border,#818b98)",
            strokeWidth: change ? "2.25" : "1",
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
              y: box.sections.length || box.label || box.packageText ? header - 11 : header / 2 + NAME_SIZE * 0.36,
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
        /* @__PURE__ */ jsx("g", { className: "node-far node-rows", display: "none", "aria-hidden": "true", children: box.sections.flatMap((rows, s) => {
          const top = box.header + box.sections.slice(0, s).reduce((h, r) => h + BODY_PAD * 2 + r.length * ROW, 0);
          return rows.map((row, i) => {
            const rowTop = top + BODY_PAD + i * ROW;
            if (rowTop < farTop + 2) return null;
            const text = textWidth(row.nameText ?? row.name, ROW_SIZE) + (row.typeText ? TYPE_GAP + textWidth(row.typeText, ROW_SIZE) : 0);
            const status = isChanged(row.changeStatus) ? row.changeStatus : null;
            return /* @__PURE__ */ jsx(
              "rect",
              {
                x: PAD_X + box.gutter,
                y: rowTop + 5,
                width: Math.max(
                  12,
                  Math.min(node.width - PAD_X * 2 - box.gutter, text)
                ),
                height: 8,
                rx: 4,
                fill: status ? CHANGE_COLORS[status] : "var(--diagram-muted,#59636e)",
                fillOpacity: status ? 0.55 : row.key ? 0.4 : 0.18
              },
              `${s}-${row.id || i}`
            );
          });
        }) }),
        /* @__PURE__ */ jsx(
          "text",
          {
            className: "node-far",
            display: "none",
            x: node.width / 2,
            y: farTop / 2 - (far.lines.length - 1) * far.size * 1.15 / 2 + far.size * 0.36,
            textAnchor: "middle",
            fill: "var(--text,#1f2328)",
            fontSize: far.size,
            fontWeight: "600",
            fontStyle: node.isAbstract ? "italic" : void 0,
            children: far.lines.map((line, i) => /* @__PURE__ */ jsx("tspan", { x: node.width / 2, dy: i ? far.size * 1.15 : 0, children: line }, i))
          }
        ),
        tag && /* @__PURE__ */ jsxs("g", { className: "change-tag", transform: `translate(${tag.x} ${tag.y})`, children: [
          /* @__PURE__ */ jsx(
            "rect",
            {
              width: tag.width,
              height: tag.height,
              rx: "9",
              fill: "var(--canvas,#ffffff)"
            }
          ),
          /* @__PURE__ */ jsx(
            "rect",
            {
              width: tag.width,
              height: tag.height,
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
              x: tag.width / 2,
              y: "12.5",
              textAnchor: "middle",
              fill: CHANGE_COLORS[change],
              fontSize: "10.5",
              fontWeight: "600",
              children: tag.text
            }
          )
        ] })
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
function CrowFoot({ at, toward: toward2, count, stroke }) {
  if (!count) return null;
  const [x, y] = at;
  const len = Math.hypot(toward2[0] - x, toward2[1] - y) || 1;
  const dx = (toward2[0] - x) / len, dy = (toward2[1] - y) / len;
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
        strokeWidth: "1",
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
        strokeWidth: "1"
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
function UMLRelation({
  edge,
  focus,
  selected,
  handlers,
  markerId,
  kind = "edge",
  accessibleName,
  jumps,
  dependenciesPlain = false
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
              d: jumps?.[i] || d,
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
              strokeLinejoin: "round",
              stroke: change ? CHANGE_COLORS[change] : edge.type === "generalization" ? "var(--diagram-inheritance,#59636e)" : "var(--diagram-edge,#59636e)",
              strokeWidth: change ? "1.4" : "1",
              strokeDasharray: edge.realization || edge.stereotype === "dependency" && !dependenciesPlain ? "6 4" : void 0,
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
        ] }, i))
      ]
    }
  );
}
function roomStyle(rooms, label) {
  const room = rooms?.get(label.id);
  return room ? { "--label-room": room.scale, "--label-origin": room.origin } : void 0;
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
  rooms,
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
          children: /* @__PURE__ */ jsx2("g", { className: "edge-label-body", style: roomStyle(rooms, label), children: label.kind !== "name" ? /* @__PURE__ */ jsx2(MultiplicityLabel, { label }) : /* @__PURE__ */ jsxs2(Fragment, { children: [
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
          ] }) })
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
var CORNER = 8;
var MARKER_ROOM = 24;
var PLAIN_ROOM = JUMP * 2;
var BEND_ROOM = JUMP + 2;
var parse = (d) => {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const points = [];
  for (let i = 0; i + 1 < n.length; i += 2)
    points.push({ x: n[i], y: n[i + 1] });
  return points;
};
var num = (v) => String(Math.round(v * 100) / 100);
function cornerRadii(p) {
  const radii = new Array(p.length).fill(0);
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const first = Math.abs(b.x - a.x) + Math.abs(b.y - a.y), second = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
    const square = Math.abs(a.y - b.y) < 0.01 && Math.abs(b.x - c.x) < 0.01 || Math.abs(a.x - b.x) < 0.01 && Math.abs(b.y - c.y) < 0.01;
    if (square) radii[i] = Math.min(CORNER, first / 2, second / 2);
  }
  return radii;
}
function markedEnds(e) {
  const fk = e.stereotype === "foreign key";
  const start = fk || e.type === "association" && Boolean(e.sourceAggregation);
  const end = fk || e.type === "generalization" || e.stereotype === "dependency" || Boolean(e.navigable) || Boolean(e.targetAggregation);
  return [start, end];
}
var roomOf = (marked) => marked ? MARKER_ROOM : PLAIN_ROOM;
var toward = (from, to, by) => {
  const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y) || 1;
  return {
    x: from.x + (to.x - from.x) / length * by,
    y: from.y + (to.y - from.y) / length * by
  };
};
function drawnRoutes(scene) {
  const routes = [];
  for (const g of scene.generalizationGroups || [])
    routes.push({
      key: `group:${g.id}`,
      paths: g.paths || [],
      rooms: [MARKER_ROOM, MARKER_ROOM]
    });
  for (const e of scene.edges || []) {
    const paths = e.branchPaths || e.paths || [];
    const rooms = paths.length === 1 && !e.branchPaths ? markedEnds(e).map(roomOf) : [MARKER_ROOM, MARKER_ROOM];
    routes.push({ key: `edge:${e.id}`, paths, rooms });
  }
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
            y1: Math.max(p[i].y, p[i - 1].y),
            // Where the route ends on this segment, with the room its
            // marker there needs.
            ends: [
              ...i === 1 ? [{ y: p[0].y, room: r.rooms[0] }] : [],
              ...i === p.length - 1 ? [{ y: p[i].y, room: r.rooms[1] }] : []
            ]
          });
    }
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
  const drawn2 = /* @__PURE__ */ new Map();
  for (const r of routes) {
    let any = false;
    const paths = r.paths.map((d) => {
      const p = parse(d);
      if (p.length < 2) return d;
      const radii = cornerRadii(p);
      let out = `M${num(p[0].x)} ${num(p[0].y)}`;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i];
        const level = Math.abs(a.y - b.y) < 0.01 && a.x !== b.x;
        const crossings = [];
        if (level) {
          const dir = b.x > a.x ? 1 : -1;
          const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
          const startRoom = i === 1 ? r.rooms[0] : BEND_ROOM + radii[i - 1];
          const endRoom = i === p.length - 1 ? r.rooms[1] : BEND_ROOM + radii[i];
          for (let k = firstAt(lo); k < uprights.length; k++) {
            const u = uprights[k];
            if (u.x >= hi) break;
            if (u.key === r.key) continue;
            if (!(u.y0 < a.y - 0.5 && u.y1 > a.y + 0.5)) continue;
            const along = (u.x - a.x) * dir;
            const length = (b.x - a.x) * dir;
            if (along < startRoom || length - along < endRoom) continue;
            if (u.ends.some((end) => Math.abs(end.y - a.y) < end.room))
              continue;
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
        if (radii[i]) {
          const before = toward(b, a, radii[i]), after = toward(b, p[i + 1], radii[i]);
          out += ` L${num(before.x)} ${num(before.y)} Q${num(b.x)} ${num(b.y)} ${num(after.x)} ${num(after.y)}`;
          any = true;
        } else out += ` L${num(b.x)} ${num(b.y)}`;
      }
      return out;
    });
    if (any) drawn2.set(r.key, paths);
  }
  return drawn2;
}

// src/canvas/labelRoom.mjs
var LABEL_BOOST = 1.7;
var CLEAR = 2;
var ORIGINS = [
  [0.5, 0.5],
  [0, 0.5],
  [1, 0.5],
  [0.5, 0],
  [0.5, 1],
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1]
];
var STEP = 0.05;
var numbers = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
var overlaps = (a, b, gap) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
function grown(l, [fx, fy], s) {
  const ox = l.x0 + (l.x1 - l.x0) * fx, oy = l.y0 + (l.y1 - l.y0) * fy;
  return {
    x0: ox + (l.x0 - ox) * s,
    x1: ox + (l.x1 - ox) * s,
    y0: oy + (l.y0 - oy) * s,
    y1: oy + (l.y1 - oy) * s
  };
}
function labelRooms(scene) {
  const labels = [];
  for (const e of scene.edges || [])
    for (const l of e.labels || []) {
      if (!l.width || !l.height) continue;
      const [w, h] = l.kind === "name" ? [l.width, l.height] : [String(l.text).length * 7 + 6, 16];
      const x = l.x + (l.width - w) / 2, y = l.y + (l.height - h) / 2;
      labels.push({ id: l.id, edge: e.id, x0: x, y0: y, x1: x + w, y1: y + h });
    }
  const rooms = /* @__PURE__ */ new Map();
  if (!labels.length) return rooms;
  const boxes = (scene.nodes || []).map((n) => ({
    x0: n.x,
    y0: n.y,
    x1: n.x + n.width,
    y1: n.y + n.height
  }));
  const runs = [];
  const addRuns = (key, paths) => {
    for (const d of paths || []) {
      const n = numbers(d);
      for (let i = 2; i + 1 < n.length; i += 2) {
        const [x0, y0, x1, y1] = [n[i - 2], n[i - 1], n[i], n[i + 1]];
        runs.push({
          key,
          level: Math.abs(y1 - y0) < 0.5,
          x0: Math.min(x0, x1),
          x1: Math.max(x0, x1),
          y0: Math.min(y0, y1),
          y1: Math.max(y0, y1)
        });
      }
    }
  };
  for (const g of scene.generalizationGroups || [])
    addRuns(`group:${g.id}`, g.paths);
  for (const e of scene.edges || []) addRuns(e.id, e.branchPaths || e.paths);
  for (const a of labels) {
    const reach = grown(a, [0.5, 0.5], LABEL_BOOST * 2 - 1);
    const near = (o) => overlaps(o, reach, CLEAR);
    const blocks = [
      ...boxes.filter(near),
      // A level line along the label (they read level), not its own: one
      // that crosses it only passes under it, as a label may cross a line.
      ...runs.filter((r) => r.key !== a.edge && r.level && near(r))
    ];
    const others = labels.filter((b) => b !== a && near(b));
    const free = (rect, scale) => !blocks.some((o) => overlaps(rect, o, CLEAR)) && !others.some((b) => overlaps(rect, grown(b, [0.5, 0.5], scale), CLEAR));
    let best = { scale: 1, origin: ORIGINS[0] };
    if (free(a, 1))
      for (const origin of ORIGINS) {
        let scale = 1;
        while (scale + STEP <= LABEL_BOOST + 1e-9 && free(grown(a, origin, scale + STEP), scale + STEP))
          scale += STEP;
        if (scale > best.scale + 1e-9) best = { scale, origin };
        if (best.scale >= LABEL_BOOST - 1e-9) break;
      }
    rooms.set(a.id, {
      scale: Math.round(best.scale * 100) / 100,
      origin: `${best.origin[0] * 100}% ${best.origin[1] * 100}%`
    });
  }
  return rooms;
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
var GLIDE_MS = 320;
var changeStates = Object.keys(CHANGE_COLORS).map((change) => `-${change}`);
var markerColor = (state, normal) => state === "-primary" ? "var(--diagram-selection,#9a6700)" : state === "-active" ? "var(--accent,#0969da)" : CHANGE_COLORS[state.slice(1)] || normal;
function UMLPackages({ packages, opened }) {
  if (!packages?.length) return null;
  return /* @__PURE__ */ jsx4("g", { className: "package-layer", "aria-hidden": "true", children: packages.map((p) => /* @__PURE__ */ jsxs3(
    "g",
    {
      "data-package": p.name,
      "data-opened": p.name === opened || void 0,
      transform: `translate(${p.x} ${p.y})`,
      children: [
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
      ]
    },
    p.name
  )) });
}
var UMLDiagram = memo(function UMLDiagram2({
  diagram,
  active = null,
  selected = null,
  opened = null,
  expanded = null,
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
  const [gliding, setGliding] = useState(false);
  const bitmap = interactive && !!backgroundURL && loadedBackground === backgroundURL && !gliding;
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
  const places = useRef(null);
  const glide = useRef(0);
  const running = useRef([]);
  useLayoutEffect(() => {
    const before = places.current;
    places.current = {
      nodes: new Map(diagram.nodes.map((n) => [n.id, n])),
      packages: new Map((diagram.packages || []).map((p) => [p.name, p]))
    };
    const svg = svgRef.current;
    if (!before || !svg?.animate) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const moved = diagram.nodes.filter((n) => {
      const was = before.nodes.get(n.id);
      return was && (was.x !== n.x || was.y !== n.y);
    });
    const sameElements = before.nodes.size === diagram.nodes.length && diagram.nodes.every((n) => before.nodes.has(n.id));
    const delta = (n) => {
      const was = before.nodes.get(n.id);
      return `${n.x - was.x},${n.y - was.y}`;
    };
    if (!moved.length || sameElements && moved.length === diagram.nodes.length && moved.every((n) => delta(n) === delta(moved[0]))) {
      if (moved.length && running.current.length) {
        for (const a of running.current) a.cancel();
        running.current = [];
        glide.current += 1;
        setGliding(false);
      }
      return;
    }
    const slide = (element, was, now) => {
      if (!element) return null;
      let from = was;
      if (element.getAnimations().length) {
        const m = new DOMMatrix(getComputedStyle(element).transform);
        from = { x: m.e, y: m.f };
        for (const a of element.getAnimations()) a.cancel();
      }
      return element.animate(
        [
          { transform: `translate(${from.x}px, ${from.y}px)` },
          { transform: `translate(${now.x}px, ${now.y}px)` }
        ],
        { duration: GLIDE_MS, easing: "ease-in-out" }
      );
    };
    const animations = [];
    for (const n of moved)
      animations.push(
        slide(
          svg.querySelector(
            `.node-layer > [data-node-id="${CSS.escape(n.id)}"]`
          ),
          before.nodes.get(n.id),
          n
        )
      );
    for (const p of diagram.packages || []) {
      const was = before.packages.get(p.name);
      if (was && (was.x !== p.x || was.y !== p.y))
        animations.push(
          slide(
            svg.querySelector(
              `.package-layer > [data-package="${CSS.escape(p.name)}"]`
            ),
            was,
            p
          )
        );
    }
    for (const layer of svg.querySelectorAll(
      ":scope > .relation-routes, :scope > .relation-label-layer, :scope > .package-layer text"
    ))
      animations.push(
        layer.animate(
          [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }],
          { duration: GLIDE_MS * 1.6 }
        )
      );
    for (const region of svg.querySelectorAll(":scope > .package-layer rect"))
      animations.push(
        region.animate(
          [{ opacity: 0.3 }, { opacity: 0.3, offset: 0.6 }, { opacity: 1 }],
          { duration: GLIDE_MS * 1.6 }
        )
      );
    const token = ++glide.current;
    running.current = animations.filter(Boolean);
    setGliding(true);
    Promise.all(animations.filter(Boolean).map((a) => a.finished)).then(
      () => {
        if (token !== glide.current) return;
        running.current = [];
        setGliding(false);
      },
      () => {
      }
    );
  }, [diagram]);
  const jumps = useMemo(() => drawnRoutes(diagram), [diagram]);
  const rooms = useMemo(() => labelRooms(diagram), [diagram]);
  const dependenciesPlain = useMemo(
    () => diagram.edges.length > 0 && diagram.edges.every((e) => e.stereotype === "dependency"),
    [diagram]
  );
  const farSize2 = useMemo(() => farSize(diagram.nodes), [diagram.nodes]);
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
                    strokeWidth: "1.1",
                    strokeLinecap: "round",
                    strokeLinejoin: "round"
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
                      strokeWidth: "1.1",
                      strokeLinejoin: "round"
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
                    strokeWidth: "1.1",
                    strokeLinejoin: "round"
                  }
                )
              },
              state
            ))
          ] }),
          /* @__PURE__ */ jsx4(UMLPackages, { packages: diagram.packages, opened }),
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
                dependenciesPlain,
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
                ...{ edge, focus: focus2, selected: selected2, handlers: handlers2, rooms }
              },
              edge.id
            ))
          ] }),
          /* @__PURE__ */ jsx4("g", { className: "node-layer", children: diagram.nodes.map((node) => /* @__PURE__ */ jsx4(
            UMLNode,
            {
              ...{ node, focus: focus2, selected: selected2, handlers: handlers2, farSize: farSize2 }
            },
            node.id
          )) })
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
    jumps,
    rooms,
    dependenciesPlain,
    farSize2
  ]);
  const overlay = useMemo(() => {
    if (!interactive || !focus) return null;
    const index2 = interactionIndex(diagram);
    const grown2 = expanded && index2.nodes.get(expanded);
    const groups = [...focus.groups].map((id) => index2.groups.get(id));
    const edges = [...focus.edges].map((id) => index2.edges.get(id));
    const nodes = [...focus.nodes].map((id) => index2.nodes.get(id)).filter(Boolean);
    return /* @__PURE__ */ jsxs3(
      "svg",
      {
        className: "diagram-overlay",
        overflow: "visible",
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
                dependenciesPlain,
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
          /* @__PURE__ */ jsxs3("g", { className: "node-layer", children: [
            nodes.filter((node) => node !== grown2).map((node) => /* @__PURE__ */ jsx4(
              UMLNode,
              {
                idPrefix: `overlay-${markerId}-`,
                ...{ node, focus, selected, farSize: farSize2 }
              },
              node.id
            )),
            grown2 && /* @__PURE__ */ jsx4(
              UMLNode,
              {
                idPrefix: `overlay-${markerId}-`,
                node: grown2,
                handlers: stableHandlers,
                focusable: false,
                expanded: true,
                ...{ focus, selected, farSize: farSize2 }
              },
              grown2.id
            )
          ] })
        ]
      },
      `${focus.primary.kind}:${focus.primary.id}`
    );
  }, [
    diagram,
    focus,
    selected,
    expanded,
    stableHandlers,
    markerId,
    interactive,
    jumps,
    dependenciesPlain,
    farSize2
  ]);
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
var LABELS_SCALE = 0.4;
var LABEL_SIZE = 13;
var LABEL_PX = 9.5;
var LABEL_BOOST2 = 1.7;
var NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
var GRID_OVERHANG = 64;
var GRID_LEVELS = 8;
function createCamera({
  canvasRef,
  worldRef,
  onZoom,
  onTap,
  onMotion,
  insets = () => NO_INSETS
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
  let lod = null, labelBoost = 1;
  function paint(moving = false) {
    const world = worldRef.current;
    world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
    if (moving) world.classList.add("moving");
    else world.classList.remove("moving");
    const level = camera.scale < LABELS_SCALE ? "far" : camera.scale < FAR_SCALE ? "mid" : "near";
    if (level !== lod) {
      lod = level;
      if (world.dataset) world.dataset.lod = level;
    }
    const boost = level !== "far" ? Math.round(
      Math.max(
        1,
        Math.min(LABEL_BOOST2, LABEL_PX / (LABEL_SIZE * camera.scale))
      ) * 20
    ) / 20 : 1;
    if (boost !== labelBoost) {
      labelBoost = boost;
      world.style.setProperty?.("--label-boost", String(boost));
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
    for (const id of pointers.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
    drag = null;
    canvas.classList.remove("dragging");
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
  function focusNodes(ids, rightInset = 0, fill = false) {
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
      fill ? Math.min(1, Math.max(0.3, fits)) : Math.min(Math.max(camera.scale, 0.85), Math.max(0.3, fits))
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
      drag = {
        startX: p.x,
        startY: p.y,
        lastX: p.x,
        lastY: p.y,
        moved: false,
        target: e.target,
        gesture: gesture()
      };
      canvas.classList.add("dragging");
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
      else {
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
        if (e.type === "pointerup" && drag && !drag.moved && drag.target)
          onTap?.(drag.target);
        drag = null;
        canvas.classList.remove("dragging");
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
  insets
}) {
  const callbacks = useRef2({ onZoom, onTap, onMotion, insets });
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
      }
    }),
    // A new camera implementation during Vite refresh needs a new controller.
    [createCamera]
  );
  useLayoutEffect2(() => {
    callbacks.current = { onZoom, onTap, onMotion, insets };
  }, [onZoom, onTap, onMotion, insets]);
  useLayoutEffect2(() => {
    controls.restoreView(diagram.key, diagram.initialFocus);
  }, [controls, diagram.key, diagram.initialFocus]);
  useLayoutEffect2(() => {
    if (focusRequest?.ids)
      controls.focusNodes(
        focusRequest.ids,
        focusRequest.rightInset,
        focusRequest.fill
      );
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
    opened = null,
    hovered,
    focusRequest,
    backgroundURL,
    fitInsets,
    onSelect,
    onZoom,
    onHover,
    onClearHover
  }, ref) {
    const canvasRef = useRef3(null), worldRef = useRef3(null);
    const [focused, setFocused] = useState2(null);
    const [expanded, setExpanded] = useState2(null);
    const expandFrom = (element, target) => {
      if (target?.kind === "node" && element?.closest?.("[data-expand]"))
        setExpanded(target.id);
    };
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
      onTap: (element) => {
        expandFrom(element, readTarget(element));
        onSelect(readTarget(element));
      },
      onMotion: clearTransient,
      insets: fitInsets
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
    if (expanded && (selected?.kind !== "node" || selected.id !== expanded))
      setExpanded(null);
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
        if (e.type === "keydown" && value?.kind === "node" && selected?.kind === "node" && selected.id === value.id && e.target?.querySelector?.("[data-expand]"))
          setExpanded(value.id);
        if (e.type === "keydown" || !controls.hasDragged()) {
          expandFrom(e.target, value);
          onSelect(value);
        }
      }
    };
    return /* @__PURE__ */ jsxs4(
      "main",
      {
        ref: canvasRef,
        id: "canvas",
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
              opened,
              expanded,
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
      const history = edge(":scope > .coord-overlay-history");
      return {
        top: top ? Math.max(0, top.bottom - box.top) : 0,
        bottom: history ? Math.max(0, box.bottom - history.top) : 0,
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
import { Button as Button5, Popover, Text as Text6, Toolbar as Toolbar5, Tooltip as Tooltip3 } from "@envsemble/envui";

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
      const words = `Changes${baselineDate ? ` since the capture of ${baselineDate}` : ""}: ${summary.words}`;
      return /* @__PURE__ */ jsx19(
        Popover,
        {
          "aria-label": "Changes in this proposal",
          side: "bottom",
          align: "end",
          width: "lg",
          trigger: (
            // The counts in words on hover, for those who do not read the
            // glyphs, and what they are counted against.
            /* @__PURE__ */ jsx19(Tooltip3, { content: words, children: /* @__PURE__ */ jsx19(
              Toolbar5.Item,
              {
                render: /* @__PURE__ */ jsx19(
                  Button5,
                  {
                    variant: "ghost",
                    className: "changes-summary",
                    "aria-label": words,
                    children: summary.marks
                  }
                )
              }
            ) })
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
  const frame = useCallback5((ids) => setFocusRequest({ ids, fill: true }), []);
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
    frame,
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
import { memo as memo4, useCallback as useCallback6, useMemo as useMemo8, useRef as useRef7, useState as useState11 } from "react";
import { Button as Button8, Theme, Toolbar as Toolbar6 } from "@envsemble/envui";

// src/viewer/HistoryScrubber.jsx
import { Slider, Surface as Surface4 } from "@envsemble/envui";
import { jsx as jsx25 } from "react/jsx-runtime";
function HistoryScrubber({ history, className = "" }) {
  const { items, value, onChange } = history;
  const at = Math.max(
    0,
    items.findIndex((item) => item.key === value)
  );
  return /* @__PURE__ */ jsx25(
    Surface4,
    {
      radius: "sm",
      padding: 1,
      className: `coord-zoom coord-history${className ? ` ${className}` : ""}`,
      children: /* @__PURE__ */ jsx25(
        Slider,
        {
          label: "History",
          min: 0,
          max: items.length - 1,
          step: 1,
          largeStep: 1,
          value: at,
          onValueChange: (index2) => {
            const item = items[index2];
            if (item && item.key !== value) onChange(item.key);
          },
          formatValue: (index2) => items[index2]?.label ?? ""
        }
      )
    }
  );
}

// src/viewer/DiagramPanel.jsx
import { jsx as jsx26, jsxs as jsxs17 } from "react/jsx-runtime";
var overlayClass = "coord-overlay-top";
function Sections({ children }) {
  return /* @__PURE__ */ jsx26(BarSurface, { className: "coord-bar-sections coord-overlay-sections", children });
}
var DiagramPanel = memo4(function DiagramPanel2(props) {
  const { payload, review, plain } = reviewedPayload(props.payload);
  if (!payload.views.length) {
    const theme = props.theme || "dark";
    return /* @__PURE__ */ jsx26(
      Theme,
      {
        theme,
        className: "coord-panel coord-empty",
        "data-theme": theme,
        children: /* @__PURE__ */ jsxs17("div", { className: "viewer", children: [
          (props.leading || props.sections) && /* @__PURE__ */ jsxs17("div", { className: overlayClass, children: [
            /* @__PURE__ */ jsx26("div", { className: "coord-overlay-start", children: props.sections && /* @__PURE__ */ jsx26(Sections, { children: props.sections }) }),
            props.leading && /* @__PURE__ */ jsx26("div", { className: "coord-overlay-end", children: /* @__PURE__ */ jsx26(Bar, { label: "Diagram tools", className: "coord-bar-tools", children: /* @__PURE__ */ jsx26("div", { className: "bar-leading", children: props.leading }) }) })
          ] }),
          /* @__PURE__ */ jsx26(
            EmptyState,
            {
              className: "coord-empty-message",
              title: payload.model.title,
              description: "No entities in this model."
            }
          ),
          props.history?.items?.length > 1 && /* @__PURE__ */ jsx26("div", { className: "coord-overlay-history", children: /* @__PURE__ */ jsx26(HistoryScrubber, { history: props.history }) })
        ] })
      }
    );
  }
  return /* @__PURE__ */ jsx26(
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
function overviewOf(own, changed) {
  if (!own || !changed) return own || null;
  const owner = /* @__PURE__ */ new Map();
  for (const p of changed.packages || [])
    for (const id of p.members) owner.set(id, `package:${p.name}`);
  const endOf = (id) => owner.get(id) || id;
  const pair = (a, b) => [a, b].sort().join("\0");
  const status = /* @__PURE__ */ new Map();
  const within = /* @__PURE__ */ new Set();
  for (const n of changed.nodes)
    if (isChanged(n.changeStatus)) {
      status.set(n.id, n.changeStatus);
      within.add(endOf(n.id));
    }
  const alike = /* @__PURE__ */ new Map();
  for (const p of changed.packages || []) {
    const all = p.members.map((id) => status.get(id));
    if (all[0] && all.every((c) => c === all[0]))
      alike.set(`package:${p.name}`, all[0]);
  }
  const across = /* @__PURE__ */ new Map(), edgeChange = /* @__PURE__ */ new Map();
  for (const e of changed.edges) {
    if (!isChanged(e.changeStatus)) continue;
    edgeChange.set(e.id, e.changeStatus);
    const [x, y] = [endOf(e.source), endOf(e.target)];
    if (x === y) within.add(x);
    else
      across.set(pair(x, y), [
        ...across.get(pair(x, y)) || [],
        e.changeStatus
      ]);
  }
  const lineChange = (e) => {
    if (!e.folded) return edgeChange.get(e.id) || e.changeStatus;
    const all = across.get(pair(e.source, e.target));
    if (!all) return e.changeStatus;
    return all.every((c) => c === all[0]) && e.folded === all.length ? all[0] : "modified";
  };
  const node = (n) => {
    if (!within.has(n.id)) return n;
    if (!n.members)
      return { ...n, changeStatus: status.get(n.id) || "modified" };
    const rows = (n.attributes || []).map((a) => {
      const change2 = status.get(a.id.slice(n.id.length + 1));
      return change2 ? { ...a, changeStatus: change2 } : a;
    });
    const change = alike.get(n.id) || "modified";
    return { ...n, changeStatus: change, attributes: rows };
  };
  return {
    ...own,
    nodes: own.nodes.map(node),
    edges: own.edges.map((e) => {
      const change = lineChange(e);
      return change === e.changeStatus ? e : { ...e, changeStatus: change };
    })
  };
}
function DiagramPanelContent({
  payload: changeView,
  theme = "dark",
  focus = null,
  leading,
  sections,
  review: changeReview = null,
  plain = null,
  identity,
  versions = null,
  history = null
}) {
  const [changesShown, setChangesShown] = useState11(true);
  const plainly = plain && !changesShown;
  const payload = plainly ? plain : changeView;
  const review = plainly ? null : changeReview;
  const { model, views, scenarios = null } = payload;
  const camera = useRef7(null), zoomStore = useMemo8(createZoomStore, []);
  const viewerRef = useRef7(null), topRef = useRef7(null);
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
  const [foldShown, setFoldShown] = useState11(false);
  const [opened, setOpened] = useState11(null);
  const [shownKey, setShownKey] = useState11(view.key);
  if (shownKey !== view.key) {
    setShownKey(view.key);
    setFoldShown(false);
    setOpened(null);
  }
  const overview = useMemo8(
    () => overviewOf(
      view.diagram.folded || plain?.views.find((v) => v.key === view.key)?.diagram.folded,
      review && view.diagram
    ),
    [view, plain, review]
  );
  const folded = foldShown ? overview : null;
  const diagram = folded || view.diagram;
  const { select, frame } = state;
  const onSelect = useCallback6(
    (target) => {
      const box = target?.kind === "node" && folded?.nodes.find((n) => n.id === target.id && n.members);
      setOpened(null);
      if (!box) {
        if (folded && target) setFoldShown(false);
        return select(target);
      }
      setFoldShown(false);
      setOpened(box.name);
      select(null);
      frame(box.members);
    },
    [folded, select, frame]
  );
  const density = useToolbarDensity(
    topRef,
    identity,
    `${views.map((v) => v.key).join()}:${!!plain}:${changesShown}`
  );
  const showViews = views.length > 1;
  const showVersions = versions?.items?.length > 1;
  const toolsBefore = !!leading || showViews || !!changes || !!plain || !!scenarios || !!overview;
  const hasTools = !!leading || showViews || showVersions || !!plain || !!scenarios;
  return /* @__PURE__ */ jsx26(Theme, { theme, className: "coord-panel", "data-theme": theme, children: /* @__PURE__ */ jsxs17(
    "div",
    {
      ref: viewerRef,
      className: `viewer${panel ? " with-panel" : ""}${changes?.fade ? " fade-unchanged" : ""}`,
      children: [
        /* @__PURE__ */ jsxs17("div", { className: overlayClass, ref: topRef, children: [
          /* @__PURE__ */ jsx26("div", { className: "coord-overlay-start", children: sections && /* @__PURE__ */ jsx26(Sections, { children: sections }) }),
          hasTools && /* @__PURE__ */ jsx26("div", { className: "coord-overlay-end", children: /* @__PURE__ */ jsxs17(Bar, { label: "Diagram tools", className: "coord-bar-tools", children: [
            leading && /* @__PURE__ */ jsx26("div", { className: "bar-leading", children: leading }),
            showViews && /* @__PURE__ */ jsx26(
              ViewSwitcher,
              {
                items: views,
                compact: density > 0,
                value: view.key,
                onChange: state.changeView
              }
            ),
            changes?.controls(),
            scenarios && /* @__PURE__ */ jsx26(
              Toolbar6.Item,
              {
                render: /* @__PURE__ */ jsx26(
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
            overview && /* @__PURE__ */ jsx26(
              Toolbar6.Item,
              {
                render: /* @__PURE__ */ jsx26(
                  Button8,
                  {
                    variant: "ghost",
                    "aria-pressed": foldShown,
                    onClick: () => setFoldShown((shown2) => !shown2),
                    children: "Overview"
                  }
                )
              }
            ),
            /* @__PURE__ */ jsx26(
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
                  }
                ]
              }
            ),
            showVersions && toolsBefore && /* @__PURE__ */ jsx26(Toolbar6.Separator, {}),
            showVersions && /* @__PURE__ */ jsx26(
              ViewSwitcher,
              {
                label: "Version",
                items: versions.items,
                compact: density > 0 || versions.items.length > 4,
                value: versions.value,
                onChange: versions.onChange
              }
            )
          ] }) })
        ] }),
        history?.items?.length > 1 && /* @__PURE__ */ jsx26("div", { className: "coord-overlay-history", children: /* @__PURE__ */ jsx26(HistoryScrubber, { history }) }),
        /* @__PURE__ */ jsx26(
          CameraControls,
          {
            className: "coord-overlay-zoom",
            zoomStore,
            onZoom: (factor) => camera.current?.zoomBy(factor),
            onReset: () => camera.current?.reset(),
            onFit: () => camera.current?.fit()
          }
        ),
        /* @__PURE__ */ jsx26(
          DiagramCanvas,
          {
            ref: camera,
            diagram,
            selected: folded ? null : state.selected,
            opened: folded ? null : opened,
            hovered: state.hovered,
            focusRequest: state.focusRequest,
            fitInsets,
            onSelect,
            onZoom: zoomStore.set,
            onHover: state.hover,
            onClearHover: state.clearHover
          }
        ),
        /* @__PURE__ */ jsx26(SidePanel, { state, model, scenarios })
      ]
    }
  ) });
}

// src/viewer/ViewerErrorBoundary.jsx
import { Component } from "react";
import { Alert as Alert2, Button as Button9 } from "@envsemble/envui";
import { jsx as jsx27 } from "react/jsx-runtime";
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
      return /* @__PURE__ */ jsx27("main", { className: "viewer-error", children: /* @__PURE__ */ jsx27(
        Alert2,
        {
          tone: "danger",
          announce: true,
          title: "The model could not be displayed",
          actions: /* @__PURE__ */ jsx27(Button9, { variant: "secondary", onClick: () => location.reload(), children: "Reload" }),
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
