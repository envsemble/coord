import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CHANGE_COLORS, UMLNode, isChanged } from "./UMLNode";
import { UMLRelation, UMLRelationLabels } from "./UMLRelation";
import { focusedElements, interactionIndex } from "./interaction";
import { UMLGeneralizationGroup } from "./UMLGeneralizationGroup";
import { drawnRoutes } from "./jumps.mjs";
import { labelRooms } from "./labelRoom.mjs";
import { farSize as farSizeOf } from "./anatomy.mjs";
import { createHighlightController } from "./highlight";

const markerStates = ["", "-active", "-primary"];
/** How long a box takes to glide to its place in another scene. */
const GLIDE_MS = 320;
const changeStates = Object.keys(CHANGE_COLORS).map((change) => `-${change}`);
const markerColor = (state, normal) =>
  state === "-primary"
    ? "var(--diagram-selection,#9a6700)"
    : state === "-active"
      ? "var(--accent,#0969da)"
      : CHANGE_COLORS[state.slice(1)] || normal;

// A domain-independent renderer. The input is ordinary graph/geometry data;
// this component has no knowledge of R5, model evidence, or application panels.
/**
 * A diagram’s packages: quiet regions behind their elements, each named in
 * its top left corner, so a group reads as one without boxing it in.
 */
/** The packages' regions, the one just `opened` from the Overview outlined. */
function UMLPackages({ packages, opened }) {
  if (!packages?.length) return null;
  return (
    <g className="package-layer" aria-hidden="true">
      {packages.map((p) => (
        <g
          key={p.name}
          data-package={p.name}
          data-opened={p.name === opened || undefined}
          transform={`translate(${p.x} ${p.y})`}
        >
          <rect
            width={p.width}
            height={p.height}
            rx="10"
            fill="var(--diagram-package,rgba(130,140,155,0.07))"
            stroke="var(--diagram-package-border,rgba(130,140,155,0.3))"
            vectorEffect="non-scaling-stroke"
          />
          <text
            x="14"
            y="21"
            fill="var(--diagram-muted,#59636e)"
            fontSize="12.5"
            fontWeight="600"
          >
            {p.name}
          </text>
        </g>
      ))}
    </g>
  );
}

export const UMLDiagram = memo(function UMLDiagram({
  diagram,
  active = null,
  selected = null,
  opened = null,
  expanded = null,
  handlers,
  backgroundURL,
}) {
  const markerId = `inheritance-${useId().replaceAll(":", "")}`;
  // Changed relations draw their arrowheads in their change colour.
  const states = useMemo(
    () =>
      diagram.edges.some((edge) => isChanged(edge.changeStatus))
        ? [...markerStates, ...changeStates]
        : markerStates,
    [diagram],
  );
  const svgRef = useRef(null);
  const highlight = useRef(null);
  const latestHandlers = useRef(handlers);
  const interactive = !!handlers;
  const [loadedBackground, setLoadedBackground] = useState(null);
  const [gliding, setGliding] = useState(false);
  const bitmap =
    interactive &&
    !!backgroundURL &&
    loadedBackground === backgroundURL &&
    !gliding;
  const focus = useMemo(
    () => focusedElements(diagram, active),
    [diagram, active],
  );
  const stableHandlers = useMemo(
    () =>
      interactive
        ? {
            onHover: (...args) => latestHandlers.current.onHover(...args),
            onFocus: (...args) => latestHandlers.current.onFocus(...args),
            onActivate: (...args) => latestHandlers.current.onActivate(...args),
          }
        : undefined,
    [interactive],
  );
  useLayoutEffect(() => {
    latestHandlers.current = handlers;
  }, [handlers]);
  // Capture initial classes for server rendering and hydration. Later state
  // changes use the sparse controller; geometry is rebuilt only for a scene.
  const initial = useMemo(
    () => ({
      active: interactive ? null : active,
      selected,
      focus: interactive ? null : focusedElements(diagram, active),
    }),
    [diagram, interactive],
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
  // Another scene of the same elements (a proposal with its changes turned
  // off, another version): the boxes and packages both show glide from where
  // they stand, and the lines and package names, drawn for the new places,
  // fade in once they arrive, the regions from faint. The live drawing shows
  // meanwhile, not the bitmap of the new scene. A scene moved as a whole
  // does not glide, and ends a glide under way.
  const places = useRef(null);
  const glide = useRef(0);
  const running = useRef([]);
  useLayoutEffect(() => {
    const before = places.current;
    places.current = {
      nodes: new Map(diagram.nodes.map((n) => [n.id, n])),
      packages: new Map((diagram.packages || []).map((p) => [p.name, p])),
    };
    const svg = svgRef.current;
    if (!before || !svg?.animate) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const moved = diagram.nodes.filter((n) => {
      const was = before.nodes.get(n.id);
      return was && (was.x !== n.x || was.y !== n.y);
    });
    const sameElements =
      before.nodes.size === diagram.nodes.length &&
      diagram.nodes.every((n) => before.nodes.has(n.id));
    const delta = (n) => {
      const was = before.nodes.get(n.id);
      return `${n.x - was.x},${n.y - was.y}`;
    };
    if (
      !moved.length ||
      (sameElements &&
        moved.length === diagram.nodes.length &&
        moved.every((n) => delta(n) === delta(moved[0])))
    ) {
      if (moved.length && running.current.length) {
        for (const a of running.current) a.cancel();
        running.current = [];
        glide.current += 1;
        setGliding(false);
      }
      return;
    }
    // From where each stands on screen: a glide still under way goes on from
    // where it has got to.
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
          { transform: `translate(${now.x}px, ${now.y}px)` },
        ],
        { duration: GLIDE_MS, easing: "ease-in-out" },
      );
    };
    const animations = [];
    for (const n of moved)
      animations.push(
        slide(
          svg.querySelector(
            `.node-layer > [data-node-id="${CSS.escape(n.id)}"]`,
          ),
          before.nodes.get(n.id),
          n,
        ),
      );
    for (const p of diagram.packages || []) {
      const was = before.packages.get(p.name);
      if (was && (was.x !== p.x || was.y !== p.y))
        animations.push(
          slide(
            svg.querySelector(
              `.package-layer > [data-package="${CSS.escape(p.name)}"]`,
            ),
            was,
            p,
          ),
        );
    }
    for (const layer of svg.querySelectorAll(
      ":scope > .relation-routes, :scope > .relation-label-layer, :scope > .package-layer text",
    ))
      animations.push(
        layer.animate(
          [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }],
          { duration: GLIDE_MS * 1.6 },
        ),
      );
    // Regions, which take their new size at once, show faintly until the
    // boxes arrive, so two passing each other do not stack.
    for (const region of svg.querySelectorAll(":scope > .package-layer rect"))
      animations.push(
        region.animate(
          [{ opacity: 0.3 }, { opacity: 0.3, offset: 0.6 }, { opacity: 1 }],
          { duration: GLIDE_MS * 1.6 },
        ),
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
      () => {},
    );
  }, [diagram]);
  // Routes as drawn: corners rounded, and where two cross, the level one
  // jumps the upright one.
  const jumps = useMemo(() => drawnRoutes(diagram), [diagram]);
  const rooms = useMemo(() => labelRooms(diagram), [diagram]);
  // A diagram all of whose lines are dependencies (one part using another)
  // draws them solid.
  const dependenciesPlain = useMemo(
    () =>
      diagram.edges.length > 0 &&
      diagram.edges.every((e) => e.stereotype === "dependency"),
    [diagram],
  );
  // Far away every name takes one size.
  const farSize = useMemo(() => farSizeOf(diagram.nodes), [diagram.nodes]);
  const geometry = useMemo(() => {
    const { focus, selected } = initial;
    const handlers = stableHandlers;
    return (
      <svg
        ref={svgRef}
        className={
          interactive
            ? bitmap
              ? "diagram-hit-layer"
              : "diagram-base"
            : focus
              ? "has-focus"
              : undefined
        }
        xmlns="http://www.w3.org/2000/svg"
        width={diagram.width}
        height={diagram.height}
        viewBox={`0 0 ${diagram.width} ${diagram.height}`}
        role={handlers ? "group" : "img"}
        aria-label={diagram.title}
        // Chromium hints SVG text for the unscaled size, so inside a CSS-scaled
        // canvas (any zoom but 100%) glyphs are wider than the laid-out text and
        // centred labels drift right past their box. Geometric precision keeps
        // glyphs and layout at the same scale.
        textRendering="geometricPrecision"
        style={{
          fontFamily:
            "-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif",
        }}
      >
        <defs>
          {states.map((state) => (
            <marker
              key={`dependency${state}`}
              id={`${markerId}-DEPENDENCY${state}`}
              markerWidth="12"
              markerHeight="12"
              refX="10"
              refY="6"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path
                d="M1 1 L10 6 L1 11"
                fill="none"
                stroke={markerColor(state, "var(--diagram-edge,#59636e)")}
                strokeWidth="1.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </marker>
          ))}
          {["SHARED", "COMPOSITE"].flatMap((aggregation) =>
            states.map((state) => (
              <marker
                key={`${aggregation}${state}`}
                id={`${markerId}-${aggregation}${state}`}
                markerWidth="15"
                markerHeight="12"
                refX="1"
                refY="6"
                orient="auto-start-reverse"
                markerUnits="userSpaceOnUse"
              >
                <path
                  d="M1 6 L7 1 L13 6 L7 11 Z"
                  fill={
                    aggregation === "COMPOSITE"
                      ? markerColor(state, "var(--diagram-edge,#59636e)")
                      : "var(--canvas,#ffffff)"
                  }
                  stroke={markerColor(state, "var(--diagram-edge,#59636e)")}
                  strokeWidth="1.1"
                  strokeLinejoin="round"
                />
              </marker>
            )),
          )}
          {states.map((state) => (
            <marker
              key={state}
              id={`${markerId}${state}`}
              markerWidth="13"
              markerHeight="12"
              refX="11"
              refY="6"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path
                d="M1 1 L11 6 L1 11 Z"
                fill="var(--canvas,#ffffff)"
                stroke={markerColor(
                  state,
                  "var(--diagram-inheritance,#59636e)",
                )}
                strokeWidth="1.1"
                strokeLinejoin="round"
              />
            </marker>
          ))}
        </defs>
        <UMLPackages packages={diagram.packages} opened={opened} />
        <g className="relation-routes">
          {(diagram.generalizationGroups || []).map((group) => (
            <UMLGeneralizationGroup
              key={group.id}
              jumps={jumps.get(`group:${group.id}`)}
              {...{ group, focus, selected, handlers, markerId }}
            />
          ))}
          {diagram.edges.map((edge) => (
            <UMLRelation
              key={edge.id}
              jumps={jumps.get(`edge:${edge.id}`)}
              dependenciesPlain={dependenciesPlain}
              {...{ edge, focus, selected, handlers, markerId }}
            />
          ))}
        </g>
        <g className="relation-label-layer">
          {(diagram.generalizationGroups || []).map((group) => (
            <UMLGeneralizationGroup
              key={group.id}
              labels
              {...{ group, focus, selected, handlers }}
            />
          ))}
          {diagram.edges.map((edge) => (
            <UMLRelationLabels
              key={edge.id}
              {...{ edge, focus, selected, handlers, rooms }}
            />
          ))}
        </g>
        <g className="node-layer">
          {diagram.nodes.map((node) => (
            <UMLNode
              key={node.id}
              {...{ node, focus, selected, handlers, farSize }}
            />
          ))}
        </g>
      </svg>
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
    farSize,
  ]);
  const overlay = useMemo(() => {
    if (!interactive || !focus) return null;
    const index = interactionIndex(diagram);
    // The expanded box, every row shown, over everything else.
    const grown = expanded && index.nodes.get(expanded);
    const groups = [...focus.groups].map((id) => index.groups.get(id));
    const edges = [...focus.edges].map((id) => index.edges.get(id));
    const nodes = [...focus.nodes]
      .map((id) => index.nodes.get(id))
      .filter(Boolean);
    return (
      <svg
        key={`${focus.primary.kind}:${focus.primary.id}`}
        className="diagram-overlay"
        overflow="visible"
        width={diagram.width}
        height={diagram.height}
        viewBox={`0 0 ${diagram.width} ${diagram.height}`}
        aria-hidden="true"
        textRendering="geometricPrecision"
        style={{
          fontFamily:
            "-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif",
        }}
      >
        <g className="relation-routes">
          {groups.map((group) => (
            <UMLGeneralizationGroup
              key={group.id}
              jumps={jumps.get(`group:${group.id}`)}
              {...{ group, focus, selected, markerId }}
            />
          ))}
          {edges.map((edge) => (
            <UMLRelation
              key={edge.id}
              jumps={jumps.get(`edge:${edge.id}`)}
              dependenciesPlain={dependenciesPlain}
              {...{ edge, focus, selected, markerId }}
            />
          ))}
        </g>
        <g className="relation-label-layer">
          {groups.map((group) => (
            <UMLGeneralizationGroup
              key={group.id}
              labels
              {...{ group, focus, selected }}
            />
          ))}
          {edges.map((edge) => (
            <UMLRelationLabels key={edge.id} {...{ edge, focus, selected }} />
          ))}
        </g>
        <g className="node-layer">
          {nodes
            .filter((node) => node !== grown)
            .map((node) => (
              <UMLNode
                key={node.id}
                idPrefix={`overlay-${markerId}-`}
                {...{ node, focus, selected, farSize }}
              />
            ))}
          {grown && (
            <UMLNode
              key={grown.id}
              idPrefix={`overlay-${markerId}-`}
              node={grown}
              handlers={stableHandlers}
              focusable={false}
              expanded
              {...{ focus, selected, farSize }}
            />
          )}
        </g>
      </svg>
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
    farSize,
  ]);
  if (!interactive) return geometry;
  return (
    <div
      className={`uml-diagram${focus ? " has-focus" : ""}`}
      style={{ width: diagram.width, height: diagram.height }}
    >
      {interactive && backgroundURL && (
        // eslint-disable-next-line envui/no-raw-graphics -- the diagram's own bitmap backdrop, at the diagram's pixel size under its SVG geometry, not a picture at one of envUI's sizes
        <img
          className={`diagram-background${bitmap ? " ready" : ""}`}
          src={backgroundURL}
          width={diagram.width}
          height={diagram.height}
          alt=""
          draggable={false}
          onLoad={() => setLoadedBackground(backgroundURL)}
        />
      )}
      {geometry}
      {overlay}
    </div>
  );
});
