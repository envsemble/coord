// What an element's box shows and how big it is, for the layout that places
// boxes and the canvas that draws them, so the two always agree.
//
// A box has a header (its kind, when it is not a plain class or table, and
// its name) and one row per member: a name on the left and its type, short,
// on the right. Code captures fold their operations into one row; a long
// list of members keeps its keys and its first members and folds the rest.
// Text the width cannot hold ends in an ellipsis; the full text is the
// row's tooltip.

/** A member row's height. */
export const ROW = 18;
/** The header with only a name, and with a kind above the name. */
export const HEADER = 32;
export const HEADER_WITH_KIND = 44;
/** The room above the first row and below the last. */
export const BODY_PAD = 5;
/** Inner padding at a box's sides. */
export const PAD_X = 10;
/** Room for a column's key mark, PK or FK, before its name. */
export const KEY_GUTTER = 24;
/** The room between a row's name and its type. */
export const TYPE_GAP = 14;
/** A box's narrowest and widest. */
export const MIN_WIDTH = 150;
export const MAX_WIDTH = 300;
/** The most member rows a box shows before it folds the rest into one. */
export const MAX_ROWS = 16;
/** The height of a box without rows. */
export const BARE_HEIGHT = 52;

/** Font sizes, in the diagram's pixels. */
export const NAME_SIZE = 13.5;
export const KIND_SIZE = 10.5;
export const ROW_SIZE = 12;

// Advance widths of the system sans-serif (Segoe UI, San Francisco and their
// like), in ems, by kind of character: close enough to size a box and to cut
// text before it overflows.
const NARROW = new Set("ijlI.,:;'|!()[]{}`ft1 ".split(""));
const WIDE = new Set("mwMW@%".split(""));
function charWidth(c) {
  if (NARROW.has(c)) return c === " " ? 0.27 : 0.3;
  if (WIDE.has(c)) return 0.86;
  if (c >= "A" && c <= "Z") return 0.64;
  if (c >= "0" && c <= "9") return 0.56;
  if (c === "_" || c === "<" || c === ">" || c === "=") return 0.56;
  return 0.53;
}
/**
 * The tag a changed element wears above its top right corner, in a
 * proposal: its word and where it stands, from the box's corner. Null for an
 * element that is not changed.
 */
const CHANGE_TAGS = { added: "New", modified: "Changed", removed: "Removed" };
export function changeTag(node) {
  const text = CHANGE_TAGS[node.changeStatus];
  if (!text) return null;
  const width = text.length * 6.2 + 14;
  return { text, x: node.width - width, y: -21, width, height: 18 };
}
/** Text's width in pixels at `size`, a little wider when `bold`. */
export function textWidth(text, size, bold = false) {
  let em = 0;
  for (const c of text) em += charWidth(c);
  return em * size * (bold ? 1.06 : 1);
}
/** Text cut with an ellipsis to fit `width` pixels at `size`. */
export function fitText(text, width, size, bold = false) {
  if (textWidth(text, size, bold) <= width) return text;
  const ellipsis = textWidth("…", size, bold);
  let used = 0,
    end = 0;
  const chars = [...text];
  for (; end < chars.length; end++) {
    const w = charWidth(chars[end]) * size * (bold ? 1.06 : 1);
    if (used + w + ellipsis > width) break;
    used += w;
  }
  return chars.slice(0, end).join("").trimEnd() + "…";
}

/**
 * A type as people say it: without its package or namespace
 * (`java.util.List<com.example.Job>` is `List<Job>`).
 */
export function shortType(type) {
  if (!type) return "";
  return String(type).replace(
    /\b(?:[a-z_$][\w$]*\.)+(?=[A-Za-z_$][\w$]*)/g,
    "",
  );
}

/** The kind a box names above its name, or none for a plain class or table. */
export function kindLabel(node) {
  if (node.stereotype === "interface") return "interface";
  if (node.stereotype === "enum") return "enum";
  if (node.stereotype === "package") return "package";
  if (node.stereotype === "object") return null;
  if (node.isAbstract) return "abstract";
  return null;
}
/** The colour family of a box's kind (see canvas.css). */
export function kindOf(node) {
  if (node.stereotype === "table") return "table";
  if (node.stereotype === "interface") return "interface";
  if (node.stereotype === "enum") return "enum";
  if (node.stereotype === "object") return "object";
  if (node.stereotype === "package") return "package";
  if (node.isAbstract) return "abstract";
  return "class";
}

function attributeRow(member, table, references) {
  // A key into a table every other one refers to names it in place of its
  // type: its line is not drawn (see hubTables in layoutDiagram.cjs).
  const refers = references?.[member.id];
  const key = !table
    ? null
    : member.primaryKeyOrder
      ? "PK"
      : member.foreignKey
        ? "FK"
        : null;
  return {
    id: member.id,
    kind: "attribute",
    name: member.slot ? member.name : member.name,
    type: member.slot
      ? `= ${member.type}`
      : refers
        ? `→ ${refers}`
        : shortType(member.type) +
          (!table && member.multiplicity && member.multiplicity !== "1"
            ? ` [${member.multiplicity}]`
            : ""),
    key,
    optional: table ? !!member.nullable : false,
    changeStatus: member.changeStatus,
    description: member.description,
    full: member.slot
      ? `${member.name} = ${member.type}`
      : member.type
        ? `${member.name} : ${member.type}${member.multiplicity ? ` [${member.multiplicity}]` : ""}${refers ? ` → ${refers}` : ""}`
        : member.name,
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
    full: member.type || member.name,
  };
}

/**
 * A box's anatomy: its kind label, header height, rows and size. `options`:
 * `foldMethods` folds operations into one row (code captures);
 * `width` fits the rows to a width already decided; `expanded` shows every
 * row, the hidden ones after those the folded box shows (so the rows its
 * lines meet keep their places), as an expanded box over the diagram does.
 */
/**
 * What a box says above its name besides its kind: its package, in a captured
 * model laid out without package regions; the base type it extends, when
 * that type is one most of the diagram extends and is drawn without lines
 * (`extends`); and, on that base type, how many extend it (`subtypes`).
 */
export function captionOf(node) {
  return [
    node.packageName,
    node.extends?.length ? `extends ${node.extends.join(", ")}` : null,
    node.subtypes ? `base of ${node.subtypes}` : null,
    node.referencedBy ? `referenced by ${node.referencedBy}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function nodeAnatomy(node, options = {}) {
  const table = node.stereotype === "table";
  const label = kindLabel(node);
  const caption = captionOf(node);
  // Above the name, small: its kind when it is not a plain class, and its
  // caption (see captionOf).
  const header = label || caption ? HEADER_WITH_KIND : HEADER;
  const attributes = (node.attributes || []).map((m) =>
    attributeRow(m, table, node.references),
  );
  const methods = node.methods || [];
  let rows = [...attributes];
  // A table's keys stay in view: its primary key first, as declared, then the
  // columns that refer to other tables; and so do the rows lines meet
  // (`linked`, see layoutDiagram.cjs) and the rows that changed.
  if (rows.length > MAX_ROWS) {
    const changed = (r) => r.changeStatus && r.changeStatus !== "unchanged";
    const linked = new Set(node.linked || []);
    const keep = new Set(
      rows
        .filter((r) => r.key || changed(r) || linked.has(r.id))
        .map((r) => r.id),
    );
    for (const r of rows) {
      if (keep.size >= MAX_ROWS - 1) break;
      keep.add(r.id);
    }
    const hidden = rows.length - keep.size;
    rows = options.expanded
      ? [
          ...rows.filter((r) => keep.has(r.id)),
          ...rows.filter((r) => !keep.has(r.id)),
        ]
      : rows.filter((r) => keep.has(r.id));
    if (hidden > 0 && !options.expanded)
      rows.push({
        id: `${node.id}:more`,
        kind: "more",
        name: `${hidden} more ${table ? "columns" : "members"}`,
        type: "",
      });
  }
  const methodRows =
    options.foldMethods && !options.expanded
      ? methods.some((m) => m.changeStatus && m.changeStatus !== "unchanged")
        ? methods
            .filter((m) => m.changeStatus && m.changeStatus !== "unchanged")
            .map(methodRow)
        : []
      : methods.map(methodRow);
  const foldedMethods =
    options.foldMethods && !options.expanded
      ? methods.length - methodRows.length
      : 0;
  if (foldedMethods > 0)
    methodRows.push({
      id: `${node.id}:operations`,
      kind: "more",
      name: `${foldedMethods} method${foldedMethods === 1 ? "" : "s"}`,
      type: "",
    });
  const gutter = table ? KEY_GUTTER : 0;
  const rowWidth = (r) =>
    r.kind === "more"
      ? textWidth(r.name, ROW_SIZE - 1) + PAD_X * 2 + gutter
      : textWidth(r.name, ROW_SIZE) +
        (r.type ? TYPE_GAP + textWidth(r.type, ROW_SIZE) : 0) +
        PAD_X * 2 +
        gutter;
  const natural = Math.max(
    MIN_WIDTH,
    textWidth(node.name, NAME_SIZE, true) + PAD_X * 2 + 8,
    caption
      ? textWidth(`${label ? `«${label}»  ` : ""}${caption}`, KIND_SIZE) +
          PAD_X * 2
      : 0,
    ...[...rows, ...methodRows].map(rowWidth),
  );
  const width = options.width ?? Math.min(MAX_WIDTH, Math.ceil(natural));
  const sections = [rows, methodRows].filter((s) => s.length);
  const bodyRows = rows.length + methodRows.length;
  // A box without rows is all header, tall enough for its name on two
  // lines from far away (see farSize).
  const height = bodyRows
    ? header + bodyRows * ROW + sections.length * BODY_PAD * 2
    : Math.max(header, BARE_HEIGHT);
  // Each row fitted to the width: a type keeps at least a third of it.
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
      typeText,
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
    packageText: caption
      ? fitText(
          caption,
          width -
            PAD_X * 2 -
            (label ? textWidth(`«${label}»  `, KIND_SIZE) : 0),
          KIND_SIZE,
        )
      : "",
    sections: sections.map((s) => s.map(fit)),
  };
}

/** The sizes, largest first, of every name in a diagram seen from far away. */
const FAR_SIZES = [22, 20, 18, 16, 14];
/** The share of names that must fit at the far size. */
const FAR_FIT = 0.9;
/** The places a name breaks in two: where words meet (`job_attachment`, `RemoteSessionCall`). */
function nameBreaks(name) {
  const breaks = [];
  for (let i = 1; i < name.length; i++) {
    const a = name[i - 1],
      b = name[i];
    if (a === "_" || a === "." || a === " " || a === "-") breaks.push(i);
    else if (a >= "a" && a <= "z" && b >= "A" && b <= "Z") breaks.push(i);
  }
  return breaks;
}
/** The height a name's lines take far away, with room round them. */
const farHeight = (count, size) => count * size * 1.2 + 8;
/**
 * A name on one line, or on two, in a box at `size`: two lines only where
 * the box is tall enough for them. Null when it fits neither way.
 */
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
/**
 * The one size every name of a diagram's boxes takes from far away, so
 * that they read alike: the largest at which nine names in ten fit their
 * box, on one line or, where the box is tall enough, two. The few that do
 * not are cut short (see farLabel), rather than every name made small for
 * the longest.
 */
export function farSize(nodes) {
  for (const size of FAR_SIZES) {
    const fit = nodes.filter((n) =>
      farLines(n.name, n.width, size, n.height),
    ).length;
    if (fit >= nodes.length * FAR_FIT) return size;
  }
  return FAR_SIZES.at(-1);
}
/** The least a name too long for its box is made, to show it whole. */
const FAR_LEAST = 12;
/**
 * An element's name as a box shows it from far away, in its header at the
 * diagram's far size: on one line, or broken in two where words meet. One of
 * the few that fit neither way is made smaller, as little as shows it whole
 * (down to FAR_LEAST), or else cut short.
 */
export function farLabel(name, width, size, height) {
  for (let at = size; at >= Math.min(size, FAR_LEAST); at -= 1) {
    const lines = farLines(name, width, at, height);
    if (lines) return { size: at, lines };
  }
  return { size, lines: [fitText(name, width - PAD_X * 2, size, true)] };
}
/** The height of a box's header far away: room for its name's lines. */
export const farHeader = (far, header, height) =>
  Math.min(height, Math.max(header, farHeight(far.lines.length, far.size) + 6));

/**
 * Where a member's row is in its box, from the box's top: the middle of its
 * row, or null when the box does not show the row (it is folded away).
 */
export function rowOffset(node, memberId) {
  if (!memberId) return null;
  const box = nodeAnatomy(node, {
    foldMethods: node.foldMethods,
    width: node.width,
  });
  let y = box.header;
  for (const rows of box.sections) {
    const i = rows.findIndex((r) => r.id === memberId);
    if (i >= 0) return y + BODY_PAD + i * ROW + ROW / 2;
    y += BODY_PAD * 2 + rows.length * ROW;
  }
  return null;
}
/**
 * The rows a relation's ends belong to, when it stands for a member: a
 * foreign key's columns and the key they refer to, or a field whose type is
 * the class at the other end.
 */
export function relationRows(relation, source, target) {
  if (relation.stereotype === "foreign key") {
    // A composite key leads with what the tables share (a tenant's id):
    // the column that tells the row apart is the one named after the other
    // table, or else the last, as is the key column it refers to.
    const columns = relation.columns || [];
    const named = columns.findIndex((c) =>
      c.toLowerCase().startsWith(target.name.toLowerCase().replace(/s$/, "")),
    );
    const at = named >= 0 ? named : columns.length - 1;
    const column = columns[at];
    const keys = relation.targetColumns || [];
    const key = keys.length === columns.length ? keys[at] : keys.at(-1);
    return {
      sourceMember: column ? `${source.id}.${column}` : null,
      targetMember: key ? `${target.id}.${key}` : null,
    };
  }
  const holds = (owner, other) => {
    const word = new RegExp(
      `(^|[^\\w$])${other.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w$])`,
    );
    return (owner.attributes || []).find((a) => word.test(shortType(a.type)))
      ?.id;
  };
  return {
    sourceMember: holds(source, target) || null,
    targetMember:
      relation.stereotype === "dependency"
        ? null
        : holds(target, source) || null,
  };
}
