import { elementClass, interactionProps, sameTarget } from "./interaction";
import { CHANGE_COLORS, isChanged } from "./UMLNode";
import { knownMultiplicity } from "../model/multiplicity";
import { changeGlyph, informativeName } from "../review/changes";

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

// Where a changed relation shows its +, ~ or − (so the change does not rest
// on colour alone): a point on its longest segments that no label covers,
// tried from the middle out, since the layout centres the name label there.
const MARK_GAP = 9;
// Room kept at a route's ends, for arrowheads, diamonds and crow's feet; a
// bend needs only the mark's own gap.
const MARK_END = 18;
const MARK_PLACES = [0.5, 0.35, 0.65, 0.2, 0.8];
export function changeMarkPoint(paths, labels = []) {
  const segments = [];
  for (const d of paths) {
    const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    for (let i = 2; i + 1 < n.length; i += 2)
      segments.push({
        from: [n[i - 2], n[i - 1]],
        to: [n[i], n[i + 1]],
        length: Math.abs(n[i] - n[i - 2]) + Math.abs(n[i + 1] - n[i - 1]),
        before: i === 2 ? MARK_END : MARK_GAP,
        after: i + 2 >= n.length ? MARK_END : MARK_GAP,
      });
  }
  const free = ({ x, y }) =>
    !labels.some(
      (l) =>
        x > l.x - MARK_GAP &&
        x < l.x + l.width + MARK_GAP &&
        y > l.y - MARK_GAP &&
        y < l.y + l.height + MARK_GAP,
    );
  for (const { from, to, length, before, after } of segments.sort(
    (a, b) => b.length - a.length,
  ))
    for (const place of MARK_PLACES) {
      if (place * length < before || (1 - place) * length < after) continue;
      const point = {
        x: from[0] + (to[0] - from[0]) * place,
        y: from[1] + (to[1] - from[1]) * place,
      };
      if (free(point)) return point;
    }
  return null;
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

function ChangeMarkGlyph({ change, at }) {
  return (
    <g
      className="edge-change-mark"
      transform={`translate(${at.x} ${at.y})`}
      aria-hidden="true"
    >
      <circle r="7.5" fill={CHANGE_COLORS[change]} />
      <text
        y="4.5"
        textAnchor="middle"
        fill="var(--canvas,#ffffff)"
        fontSize="13"
        fontWeight="700"
      >
        {changeGlyph(change)}
      </text>
    </g>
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
  const mark = change ? changeMarkPoint(routes, edge.labels) : null;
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
            strokeDasharray={
              change === "removed"
                ? "2 4"
                : edge.realization || edge.stereotype === "dependency"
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
      {mark && <ChangeMarkGlyph change={change} at={mark} />}
    </g>
  );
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
      ))}
    </g>
  );
}
