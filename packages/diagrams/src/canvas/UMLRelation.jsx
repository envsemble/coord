import { elementClass, interactionProps, sameTarget } from "./interaction";
import { CHANGE_COLORS, isChanged } from "./UMLNode";
import { knownMultiplicity } from "../model/multiplicity";
import { informativeName } from "../review/changes";

function relationName(edge) {
  if (edge.type === "generalization")
    return `${edge.sourceName} ${edge.realization ? "implements" : "inherits"} ${edge.targetName}`;
  const own = informativeName(edge);
  if (!own && edge.stereotype === "dependency")
    return `${edge.sourceName} uses ${edge.targetName}`;
  const end = (name, count) =>
    knownMultiplicity(count) ? `${name} (${count})` : name;
  return `${own || edge.stereotype || "Association"}: ${end(edge.sourceName, edge.sourceMultiplicity)}, ${end(edge.targetName, edge.targetMultiplicity)}`;
}

// A foreign key's ends in crow's-foot notation, read from its counts: at
// each end the most (a foot for many, a bar for one) beside the box, and the
// fewest (a ring for none, a bar for one) further out.
const pointsOf = (d) =>
  [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
function crowEnd(count) {
  const [min, max] = String(count || "")
    .split("..")
    .concat(String(count || "").includes("..") ? [] : [count]);
  const many = max === "*" || Number(max) > 1;
  const optional = min === "0";
  return { many, optional };
}
function CrowFoot({ at, toward, count, stroke }) {
  if (!count) return null;
  const [x, y] = at;
  const len = Math.hypot(toward[0] - x, toward[1] - y) || 1;
  const dx = (toward[0] - x) / len,
    dy = (toward[1] - y) / len;
  const px = -dy,
    py = dx;
  const p = (along, across) =>
    `${(x + dx * along + px * across).toFixed(1)} ${(y + dy * along + py * across).toFixed(1)}`;
  const { many, optional } = crowEnd(count);
  const parts = [];
  if (many)
    parts.push(
      `M${p(0, -7)} L${p(12, 0)} L${p(0, 7)} M${p(0, 0)} L${p(12, 0)}`,
    );
  else parts.push(`M${p(7, -6)} L${p(7, 6)}`);
  if (!optional) parts.push(`M${p(16, -6)} L${p(16, 6)}`);
  return (
    <g className="crow-foot" aria-hidden="true">
      <path
        d={parts.join(" ")}
        fill="none"
        stroke={stroke}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {optional && (
        <circle
          cx={x + dx * 21}
          cy={y + dy * 21}
          r="4"
          fill="var(--canvas,#ffffff)"
          stroke={stroke}
          strokeWidth="1.4"
        />
      )}
    </g>
  );
}
function CrowFeet({ edge, d, stroke }) {
  const points = pointsOf(d);
  if (points.length < 2) return null;
  return (
    <>
      <CrowFoot
        at={points[0]}
        toward={points[1]}
        count={edge.sourceMultiplicity}
        stroke={stroke}
      />
      <CrowFoot
        at={points.at(-1)}
        toward={points.at(-2)}
        count={edge.targetMultiplicity}
        stroke={stroke}
      />
    </>
  );
}

export function UMLRelation({
  edge,
  focus,
  selected,
  handlers,
  markerId,
  kind = "edge",
  accessibleName,
  jumps,
  dependenciesPlain = false,
}) {
  const target = { kind, id: edge.id };
  const highlighted = focus?.[kind === "group" ? "groups" : "edges"]?.has(
    edge.id,
  );
  const change = isChanged(edge.changeStatus) ? edge.changeStatus : null;
  // A changed relation keeps its change colour, arrowheads included, whatever
  // its highlight; its selection shows as a halo instead.
  const markerState = change
    ? `-${change}`
    : sameTarget(target, focus?.primary)
      ? "-primary"
      : highlighted
        ? "-active"
        : "";
  const aggregationMarker = (kind) =>
    ["SHARED", "COMPOSITE"].includes(kind)
      ? `url(#${markerId}-${kind}${markerState})`
      : undefined;
  const name =
    accessibleName ||
    `${relationName(edge)}${change ? `, ${change === "added" ? "new" : change === "removed" ? "removed" : "changed"}` : ""}`;
  const routes = edge.branchPaths || edge.paths;
  return (
    <g
      className={`${elementClass(kind, edge.id, focus, selected)} relation-route${edge.type === "generalization" ? " generalization" : ""}${change ? " changed" : ""}`}
      data-edge={edge.id}
      data-element-kind={kind}
      data-element-id={edge.id}
      data-source={edge.source}
      data-target={edge.target}
      data-change={edge.changeStatus}
      aria-label={name}
      aria-pressed={handlers ? sameTarget(target, selected) : undefined}
      {...interactionProps(target, handlers)}
    >
      <title>{name}</title>
      {routes.map((d, i) => (
        <g key={i}>
          {change && (
            <path
              className="edge-halo"
              d={jumps?.[i] || d}
              fill="none"
              stroke="transparent"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <path
            className="edge-path"
            d={jumps?.[i] || d}
            fill="none"
            strokeLinejoin="round"
            stroke={
              change
                ? CHANGE_COLORS[change]
                : edge.type === "generalization"
                  ? "var(--diagram-inheritance,#59636e)"
                  : "var(--diagram-edge,#59636e)"
            }
            strokeWidth={change ? "2" : "1.4"}
            // Dashed: a realization, or a dependency among other kinds of
            // line; where every line is a dependency, the dashes would set
            // nothing apart. A change shows in its colour alone.
            strokeDasharray={
              edge.realization ||
              (edge.stereotype === "dependency" && !dependenciesPlain)
                ? "6 4"
                : undefined
            }
            markerStart={
              edge.type === "association"
                ? aggregationMarker(edge.sourceAggregation)
                : undefined
            }
            markerEnd={
              edge.type === "generalization" && !edge.branchPaths
                ? `url(#${markerId}${markerState})`
                : edge.stereotype === "dependency" || edge.navigable
                  ? `url(#${markerId}-DEPENDENCY${markerState})`
                  : aggregationMarker(edge.targetAggregation)
            }
          />
          {edge.stereotype === "foreign key" && (
            <CrowFeet
              edge={edge}
              d={d}
              stroke={
                change ? CHANGE_COLORS[change] : "var(--diagram-edge,#59636e)"
              }
            />
          )}
          {handlers && (
            <path
              className="edge-hit"
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth="10"
              vectorEffect="non-scaling-stroke"
              pointerEvents="stroke"
            />
          )}
        </g>
      ))}
    </g>
  );
}

/** How far, and about which point, a label grows zoomed out (labelRoom.mjs). */
function roomStyle(rooms, label) {
  const room = rooms?.get(label.id);
  return room
    ? { "--label-room": room.scale, "--label-origin": room.origin }
    : undefined;
}

function MultiplicityLabel({ label }) {
  return (
    <g
      className="multiplicity"
      data-end={label.kind}
      data-node-id={label.nodeId}
    >
      <rect
        x={label.width / 2 - (label.text.length * 7 + 6) / 2}
        y={label.height / 2 - 8}
        width={label.text.length * 7 + 6}
        height="16"
        rx="3"
        fill="var(--canvas,#ffffff)"
      />
      <text
        x={label.width / 2}
        y={label.height / 2 + 4}
        textAnchor="middle"
        fill="var(--diagram-label,#1f2328)"
        fontSize="12"
        fontWeight="600"
      >
        {label.text}
      </text>
    </g>
  );
}

export function UMLRelationLabels({
  edge,
  focus,
  selected,
  handlers,
  rooms,
  kind = "edge",
}) {
  const target = { kind, id: edge.id };
  if (!edge.labels.length) return null;
  return (
    <g
      className={`${elementClass(kind, edge.id, focus, selected)} relation-labels`}
      data-edge={edge.id}
      data-element-kind={kind}
      data-element-id={edge.id}
      data-change={edge.changeStatus}
      aria-hidden="true"
      {...interactionProps(target, handlers, false)}
    >
      {edge.labels.map((label) => (
        <g
          className="edge-label"
          key={label.id}
          transform={`translate(${label.x} ${label.y})`}
        >
          <g className="edge-label-body" style={roomStyle(rooms, label)}>
            {label.kind !== "name" ? (
              <MultiplicityLabel label={label} />
            ) : (
              <>
                <rect
                  width={label.width}
                  height={label.height}
                  rx="3"
                  fill="var(--canvas,#ffffff)"
                />
                <text
                  x={label.width / 2}
                  textAnchor="middle"
                  fill="var(--diagram-label,#1f2328)"
                  fontSize="13"
                >
                  {label.text.split("\n").map((line, i) => (
                    <tspan key={i} x={label.width / 2} y={17 + i * 17}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </>
            )}
          </g>
        </g>
      ))}
    </g>
  );
}
