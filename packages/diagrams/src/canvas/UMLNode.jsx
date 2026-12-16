import { elementClass, interactionProps, sameTarget } from "./interaction";
import {
  BODY_PAD,
  KIND_SIZE,
  NAME_SIZE,
  PAD_X,
  ROW,
  ROW_SIZE,
  TYPE_GAP,
  changeTag,
  farHeader,
  farLabel,
  nodeAnatomy,
  textWidth,
} from "./anatomy.mjs";

// A proposal's marks are drawn with presentation attributes, so they survive
// static exports and the bitmap backdrop; the theme supplies the colours.
export const CHANGE_COLORS = {
  added: "var(--change-added,#1a7f37)",
  modified: "var(--change-modified,#9a6700)",
  removed: "var(--change-removed,#cf222e)",
};
const MEMBER_GLYPHS = { added: "+", modified: "~", removed: "−" };
export const isChanged = (status) => !!CHANGE_COLORS[status];

// Each kind's header colour (see canvas.css), with a fallback for exports
// read without the stylesheet.
const KIND_FILL = {
  class: "var(--kind-class,#e3efe6)",
  abstract: "var(--kind-abstract,#eef0e4)",
  interface: "var(--kind-interface,#ece4f2)",
  enum: "var(--kind-enum,#f6eccd)",
  table: "var(--kind-table,#dcefee)",
  object: "var(--kind-object,#f4e3e1)",
  package: "var(--kind-package,#eceef0)",
};

// A described element or member shows its description as its tooltip.
const Tooltip = ({ text }) => (text ? <title>{text}</title> : null);

/** One member row: its key mark, its name and its type, marked when changed. */
function Row({ row, y, width, gutter }) {
  const status = isChanged(row.changeStatus) ? row.changeStatus : null;
  const color = status ? CHANGE_COLORS[status] : undefined;
  const baseline = y + 13;
  // The full text shows on hover only where the row shortens it.
  const shortened =
    row.nameText !== row.name || (row.type && row.typeText !== row.type);
  const tip = [shortened && row.full, row.description]
    .filter(Boolean)
    .join("\n");
  // What the box leaves out, as a link that expands it in place.
  if (row.kind === "more")
    return (
      <text
        className="row-more"
        data-expand=""
        x={PAD_X + gutter}
        y={baseline}
        fontSize={ROW_SIZE - 1}
        fill="var(--diagram-link,#0969da)"
      >
        {row.nameText}
      </text>
    );
  return (
    <g
      className={`row${row.key ? ` row-key row-${row.key.toLowerCase()}` : ""}`}
      data-change={status || undefined}
    >
      <Tooltip text={tip} />
      {status && (
        <text
          x={4}
          y={baseline}
          fontSize={ROW_SIZE}
          fontWeight="700"
          fill={color}
        >
          {MEMBER_GLYPHS[status]}
        </text>
      )}
      {row.key && (
        <text
          className="row-key-mark"
          x={PAD_X - 1}
          y={baseline - 1}
          fontSize="8.5"
          fontWeight="700"
          letterSpacing="0.04em"
          fill={color || "var(--diagram-key,#9a6700)"}
        >
          {row.key}
        </text>
      )}
      <text
        className="row-name"
        x={PAD_X + gutter}
        y={baseline}
        fill={color || "var(--text,#1f2328)"}
        fontWeight={row.key === "PK" ? "600" : undefined}
        textDecoration={status === "removed" ? "line-through" : undefined}
      >
        {row.nameText}
      </text>
      {row.typeText && (
        <text
          className="row-type"
          x={width - PAD_X}
          y={baseline}
          textAnchor="end"
          fill={color || "var(--diagram-attribute,#59636e)"}
          fillOpacity={row.optional ? 0.72 : undefined}
        >
          {row.typeText}
        </text>
      )}
    </g>
  );
}

export function UMLNode({
  node,
  focus,
  selected,
  handlers,
  idPrefix = "",
  farSize = 18,
  expanded = false,
  focusable = true,
}) {
  const target = { kind: "node", id: node.id };
  const box = nodeAnatomy(node, {
    foldMethods: node.foldMethods,
    width: node.width,
    expanded,
  });
  // Expanded, the box grows down over what lies below it to show every row.
  const height = expanded ? Math.max(node.height, box.height) : node.height;
  const change = isChanged(node.changeStatus) ? node.changeStatus : null;
  const tag = change && changeTag(node);
  const headerFill = KIND_FILL[box.kind] || KIND_FILL.class;
  // A box without rows is all header, also when its lines made it taller.
  const header = box.sections.length ? Math.min(box.header, height) : height;
  const radius = 6;
  // Far away, a box shows only its name, larger, in its header, as large as
  // every other box's.
  const far = farLabel(node.name, node.width, farSize, height);
  const farTop = farHeader(far, header, height);
  const headerShape = (h) =>
    h >= height
      ? `M0 ${radius} a${radius} ${radius} 0 0 1 ${radius} -${radius} H${node.width - radius} a${radius} ${radius} 0 0 1 ${radius} ${radius} V${height - radius} a${radius} ${radius} 0 0 1 -${radius} ${radius} H${radius} a${radius} ${radius} 0 0 1 -${radius} -${radius} Z`
      : `M0 ${h} V${radius} a${radius} ${radius} 0 0 1 ${radius} -${radius} H${node.width - radius} a${radius} ${radius} 0 0 1 ${radius} ${radius} V${h} Z`;
  let y = header;
  return (
    <g
      id={`${idPrefix}node-${node.id}`}
      className={`${elementClass("node", node.id, focus, selected)}${change ? " changed" : ""}${expanded ? " expanded" : ""}`}
      data-name={node.name}
      data-node-id={node.id}
      data-kind={box.kind}
      data-element-kind="node"
      data-element-id={node.id}
      data-change={node.changeStatus}
      aria-label={tag ? `${node.name}, ${tag.text.toLowerCase()}` : node.name}
      aria-pressed={handlers ? sameTarget(target, selected) : undefined}
      transform={`translate(${node.x} ${node.y})`}
      {...interactionProps(target, handlers, focusable)}
    >
      <Tooltip text={node.description} />
      {change && (
        <rect
          className="node-ring"
          x="-5"
          y="-5"
          width={node.width + 10}
          height={height + 10}
          rx={radius + 4}
          fill="none"
          stroke="transparent"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <rect
        className="node-box"
        width={node.width}
        height={height}
        rx={radius}
        fill="var(--surface,#ffffff)"
      />
      <path className="node-header" d={headerShape(header)} fill={headerFill} />
      <path
        className="node-header node-far"
        display="none"
        d={headerShape(farTop)}
        fill={headerFill}
      />
      <rect
        className="node-outline"
        width={node.width}
        height={height}
        rx={radius}
        fill="none"
        stroke={
          change ? CHANGE_COLORS[change] : "var(--diagram-border,#818b98)"
        }
        strokeWidth={change ? "2.25" : "1"}
        vectorEffect="non-scaling-stroke"
      />
      <g className="node-near">
        {(box.label || box.packageText) && (
          <text
            className="node-kind"
            x={node.width / 2}
            y={16}
            textAnchor="middle"
            fontSize={KIND_SIZE}
            fill="var(--diagram-muted,#59636e)"
          >
            {box.label && `«${box.label}»`}
            {box.label && box.packageText && "\u2002"}
            {box.packageText && (
              <tspan className="node-package" fillOpacity="0.8">
                {box.packageText}
              </tspan>
            )}
          </text>
        )}
        <text
          className="node-name"
          x={node.width / 2}
          y={
            box.sections.length || box.label || box.packageText
              ? header - 11
              : header / 2 + NAME_SIZE * 0.36
          }
          textAnchor="middle"
          fill="var(--text,#1f2328)"
          fontSize={NAME_SIZE}
          fontWeight="600"
          fontStyle={node.isAbstract ? "italic" : undefined}
          textDecoration={change === "removed" ? "line-through" : undefined}
        >
          {box.nameText}
        </text>
        {box.sections.map((rows, s) => {
          const top = y;
          y += BODY_PAD * 2 + rows.length * ROW;
          return (
            <g
              key={s}
              className={s ? "methods" : "attributes"}
              fontSize={ROW_SIZE}
            >
              {s > 0 && (
                <path
                  d={`M0 ${top} H${node.width}`}
                  stroke="var(--diagram-divider,#d1d9e0)"
                />
              )}
              {rows.map((row, i) => (
                <Row
                  key={row.id || i}
                  row={row}
                  y={top + BODY_PAD + i * ROW}
                  width={node.width}
                  gutter={box.gutter}
                />
              ))}
            </g>
          );
        })}
      </g>
      {/* Far away, each row a faint bar in its place, so a line that meets
          a row (a foreign key's column) still meets something; keys
          stronger, changed rows in their change's colour. */}
      <g className="node-far node-rows" display="none" aria-hidden="true">
        {box.sections.flatMap((rows, s) => {
          const top =
            box.header +
            box.sections
              .slice(0, s)
              .reduce((h, r) => h + BODY_PAD * 2 + r.length * ROW, 0);
          return rows.map((row, i) => {
            const rowTop = top + BODY_PAD + i * ROW;
            if (rowTop < farTop + 2) return null;
            const text =
              textWidth(row.nameText ?? row.name, ROW_SIZE) +
              (row.typeText ? TYPE_GAP + textWidth(row.typeText, ROW_SIZE) : 0);
            const status = isChanged(row.changeStatus)
              ? row.changeStatus
              : null;
            return (
              <rect
                key={`${s}-${row.id || i}`}
                x={PAD_X + box.gutter}
                y={rowTop + 5}
                width={Math.max(
                  12,
                  Math.min(node.width - PAD_X * 2 - box.gutter, text),
                )}
                height={8}
                rx={4}
                fill={
                  status
                    ? CHANGE_COLORS[status]
                    : "var(--diagram-muted,#59636e)"
                }
                fillOpacity={status ? 0.55 : row.key ? 0.4 : 0.18}
              />
            );
          });
        })}
      </g>
      <text
        className="node-far"
        display="none"
        x={node.width / 2}
        y={
          farTop / 2 -
          ((far.lines.length - 1) * far.size * 1.15) / 2 +
          far.size * 0.36
        }
        textAnchor="middle"
        fill="var(--text,#1f2328)"
        fontSize={far.size}
        fontWeight="600"
        fontStyle={node.isAbstract ? "italic" : undefined}
      >
        {far.lines.map((line, i) => (
          <tspan key={i} x={node.width / 2} dy={i ? far.size * 1.15 : 0}>
            {line}
          </tspan>
        ))}
      </text>
      {/* Above the box's corner, clear of its caption; hidden far away. */}
      {tag && (
        <g className="change-tag" transform={`translate(${tag.x} ${tag.y})`}>
          <rect
            width={tag.width}
            height={tag.height}
            rx="9"
            fill="var(--canvas,#ffffff)"
          />
          <rect
            width={tag.width}
            height={tag.height}
            rx="9"
            fill={CHANGE_COLORS[change]}
            fillOpacity="0.18"
            stroke={CHANGE_COLORS[change]}
            strokeOpacity="0.5"
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={tag.width / 2}
            y="12.5"
            textAnchor="middle"
            fill={CHANGE_COLORS[change]}
            fontSize="10.5"
            fontWeight="600"
          >
            {tag.text}
          </text>
        </g>
      )}
    </g>
  );
}
