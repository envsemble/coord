import { reviewedPayload } from "./reviewedPayload";
import { useOverlayInsets } from "./useOverlayInsets";
import { useToolbarDensity } from "./useToolbarDensity";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { Button, Theme, Toolbar } from "@envsemble/envui";
import { EmptyState } from "../ui/EmptyState";
import { DiagramCanvas } from "../canvas/DiagramCanvas";
import { isChanged } from "../canvas/UMLNode";
import { ViewSwitcher } from "../ui/ViewSwitcher";
import { CameraControls } from "./CameraControls";
import { HistoryScrubber } from "./HistoryScrubber";
import { Bar, BarSurface } from "../ui/Bar";
import { ViewMenu } from "../ui/ViewMenu";
import {
  ExportMenu,
  downloadData,
  downloadPNG,
  exportScope,
} from "../ui/ExportMenu";
import { ImageIcon } from "../ui/icons";
import { diagramMarkup } from "../canvas/diagramMarkup";
import {
  resolvedColours,
  svgMarkupToPNG,
  themedSVG,
} from "../canvas/diagramImage";
import { createZoomStore } from "./zoomStore";
import { useViewerState } from "./useViewerState";
import { SidePanel } from "./SidePanel";

// One band along the canvas's top, as a page's header: the host's own
// navigation (`sections`) at its start, the diagram's tools, in words, at its
// end, on a soft fade of the page colour rather than on surfaces of their own.
// The zoom stands alone in the bottom corner. useToolbarDensity compacts the
// band as it narrows.
const overlayClass = "coord-overlay-top";

/** The host's navigation, such as its breadcrumbs, at the band's start. */
function Sections({ children }) {
  return (
    <BarSurface className="coord-bar-sections coord-overlay-sections">
      {children}
    </BarSurface>
  );
}

// A proposal shows its change view, its review data travelling as an extra
// prop. The payloads of one family (a capture and the proposals over it, laid
// out together) render in the same mounted panel, so switching among them
// keeps the camera, the view and the selection. The panel's root is an envUI
// Theme, so the host's `theme` drives envUI's tokens inside it (and in the
// popups envUI portals out of it). Memoized, so a host re-rendering with the
// same props leaves the viewer alone. A reader can turn a proposal's changes
// off and see it plainly; the choice holds while the panel stays mounted.
// `versions` lists the family's versions for the host to switch between
// (`{ items: [{ key, label }], value, onChange }`), a capture's later
// captures by date and its proposals after them. `history`, in the same
// shape, lists a model's versions across the host's work in time, for a
// scrubber along the canvas's bottom (HistoryScrubber).
export const DiagramPanel = memo(function DiagramPanel(props) {
  const { payload, review, plain } = reviewedPayload(props.payload);
  if (!payload.views.length) {
    const theme = props.theme || "dark";
    return (
      <Theme
        theme={theme}
        className="coord-panel coord-empty"
        data-theme={theme}
      >
        <div className="viewer">
          {(props.leading || props.sections) && (
            <div className={overlayClass}>
              <div className="coord-overlay-start">
                {props.sections && <Sections>{props.sections}</Sections>}
              </div>
              {props.leading && (
                <div className="coord-overlay-end">
                  <Bar label="Diagram tools" className="coord-bar-tools">
                    <div className="bar-leading">{props.leading}</div>
                  </Bar>
                </div>
              )}
            </div>
          )}
          <EmptyState
            className="coord-empty-message"
            title={payload.model.title}
            description="No entities in this model."
          />
          {props.history?.items?.length > 1 && (
            <div className="coord-overlay-history">
              <HistoryScrubber history={props.history} />
            </div>
          )}
        </div>
      </Theme>
    );
  }
  return (
    <DiagramPanelContent
      {...props}
      payload={payload}
      review={review}
      plain={plain}
      identity={props.payload.family || payload.model.id}
    />
  );
});
/**
 * The folded `own` scene of a view, marked with the changes of `changed`,
 * the change view it folds; `own` as it is without one.
 */
function overviewOf(own, changed) {
  if (!own || !changed) return own || null;
  const owner = new Map();
  for (const p of changed.packages || [])
    for (const id of p.members) owner.set(id, `package:${p.name}`);
  const endOf = (id) => owner.get(id) || id;
  const pair = (a, b) => [a, b].sort().join("\u0000");
  const status = new Map();
  const within = new Set();
  for (const n of changed.nodes)
    if (isChanged(n.changeStatus)) {
      status.set(n.id, n.changeStatus);
      within.add(endOf(n.id));
    }
  // A package all of whose elements changed alike (all added, all removed)
  // changed so; any other that holds a change is modified.
  const alike = new Map();
  for (const p of changed.packages || []) {
    const all = p.members.map((id) => status.get(id));
    if (all[0] && all.every((c) => c === all[0]))
      alike.set(`package:${p.name}`, all[0]);
  }
  const across = new Map(),
    edgeChange = new Map();
  for (const e of changed.edges) {
    if (!isChanged(e.changeStatus)) continue;
    edgeChange.set(e.id, e.changeStatus);
    const [x, y] = [endOf(e.source), endOf(e.target)];
    if (x === y) within.add(x);
    else
      across.set(pair(x, y), [
        ...(across.get(pair(x, y)) || []),
        e.changeStatus,
      ]);
  }
  // A line between packages: as every relation it stands for changed, when
  // they all changed alike, else modified. A relation between two elements
  // outside every package keeps its own change.
  const lineChange = (e) => {
    if (!e.folded) return edgeChange.get(e.id) || e.changeStatus;
    const all = across.get(pair(e.source, e.target));
    if (!all) return e.changeStatus;
    return all.every((c) => c === all[0]) && e.folded === all.length
      ? all[0]
      : "modified";
  };
  const node = (n) => {
    if (!within.has(n.id)) return n;
    if (!n.members)
      return { ...n, changeStatus: status.get(n.id) || "modified" };
    const rows = (n.attributes || []).map((a) => {
      const change = status.get(a.id.slice(n.id.length + 1));
      return change ? { ...a, changeStatus: change } : a;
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
    }),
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
  history = null,
}) {
  const [changesShown, setChangesShown] = useState(true);
  const plainly = plain && !changesShown;
  const payload = plainly ? plain : changeView;
  const review = plainly ? null : changeReview;
  const { model, views, scenarios = null } = payload;
  const camera = useRef(null),
    zoomStore = useMemo(createZoomStore, []);
  const viewerRef = useRef(null),
    topRef = useRef(null);
  const fitInsets = useOverlayInsets(viewerRef);
  const state = useViewerState({
    model,
    views,
    scenarios,
    review,
    focus,
    identity,
    cameraRef: camera,
  });
  const { view, changes, panel } = state;
  // A grouped diagram can show its packages folded, each one box (its
  // Overview, a toggle in the band); choosing one opens the whole diagram on
  // that package's elements, and the toggle leads back.
  const [foldShown, setFoldShown] = useState(false);
  // The package last opened from it, outlined until another choice.
  const [opened, setOpened] = useState(null);
  // Each view and version opens unfolded.
  const [shownKey, setShownKey] = useState(view.key);
  if (shownKey !== view.key) {
    setShownKey(view.key);
    setFoldShown(false);
    setOpened(null);
  }
  // A proposal's change view folds as the proposal does: a package is marked
  // changed where a change lies within it (an element, or a relation between
  // two of its elements), its changed elements' rows marked too, and a line
  // between packages takes the change of the relations it stands for.
  const overview = useMemo(
    () =>
      overviewOf(
        view.diagram.folded ||
          plain?.views.find((v) => v.key === view.key)?.diagram.folded,
        review && view.diagram,
      ),
    [view, plain, review],
  );
  const folded = foldShown ? overview : null;
  const diagram = folded || view.diagram;
  const { select, frame } = state;
  const onSelect = useCallback(
    (target) => {
      const box =
        target?.kind === "node" &&
        folded?.nodes.find((n) => n.id === target.id && n.members);
      setOpened(null);
      if (!box) {
        // An element outside every package is shown in the whole diagram.
        if (folded && target) setFoldShown(false);
        return select(target);
      }
      setFoldShown(false);
      setOpened(box.name);
      select(null);
      frame(box.members);
    },
    [folded, select, frame],
  );
  // Within a family the toolbar keeps its density; another member's controls
  // are measured as they appear.
  const density = useToolbarDensity(
    topRef,
    identity,
    `${views.map((v) => v.key).join()}:${!!plain}:${changesShown}`,
  );
  const showViews = views.length > 1;
  const showVersions = versions?.items?.length > 1;
  // The whole diagram shown (unfolded, wherever the camera is), in this
  // theme, without hover or selection, as the standalone viewer's image
  // exports draw it.
  const image = () => {
    const markup = diagramMarkup(view.diagram);
    return themedSVG(
      markup,
      resolvedColours(viewerRef.current || document.documentElement, markup),
    ).image;
  };
  const fileName = `${payload.exports?.slug || "diagram"}-${view.key}-${theme}`;
  const scope = exportScope(views, view.key);
  const exportChoices = [
    {
      key: "png-download",
      label: "PNG image",
      description: `${scope}, ${theme} theme, high resolution`,
      icon: <ImageIcon />,
      onSelect: () =>
        downloadPNG(() => svgMarkupToPNG(image()), `${fileName}.png`),
    },
    {
      key: "svg-download",
      label: "SVG image",
      description: `${scope}, ${theme} theme`,
      icon: <ImageIcon />,
      onSelect: () => downloadData(image(), `${fileName}.svg`, "image/svg+xml"),
    },
  ];
  return (
    <Theme theme={theme} className="coord-panel" data-theme={theme}>
      <div
        ref={viewerRef}
        className={`viewer${panel ? " with-panel" : ""}${changes?.fade ? " fade-unchanged" : ""}`}
      >
        <div className={overlayClass} ref={topRef}>
          <div className="coord-overlay-start">
            {sections && <Sections>{sections}</Sections>}
          </div>
          <div className="coord-overlay-end">
            <Bar label="Diagram tools" className="coord-bar-tools">
              {leading && <div className="bar-leading">{leading}</div>}
              {showViews && (
                <ViewSwitcher
                  items={views}
                  compact={density > 0}
                  value={view.key}
                  onChange={state.changeView}
                />
              )}
              {scenarios && (
                <Toolbar.Item
                  render={
                    <Button
                      variant="ghost"
                      aria-pressed={panel === "scenarios"}
                      aria-controls="side-panel"
                      onClick={() => state.togglePanel("scenarios")}
                    >
                      Model guide
                    </Button>
                  }
                />
              )}
              {overview && (
                <Toolbar.Item
                  render={
                    <Button
                      variant="ghost"
                      aria-pressed={foldShown}
                      onClick={() => setFoldShown((shown) => !shown)}
                    >
                      Overview
                    </Button>
                  }
                />
              )}
              <ViewMenu
                items={[
                  plain && {
                    key: "changes",
                    label: "Show changes",
                    checked: changesShown,
                    onChange: setChangesShown,
                  },
                  changes && {
                    key: "fade",
                    label: "Fade what stays the same",
                    checked: changes.fade,
                    onChange: changes.setFade,
                  },
                ]}
              />
              <ExportMenu items={exportChoices} inWords />
              {/* Last, so it keeps its place as the tools before it come
                  and go from one version to the next, and set apart from
                  them, so a pressed tool does not read as a version. */}
              {showVersions && <Toolbar.Separator />}
              {showVersions && (
                <ViewSwitcher
                  label="Version"
                  items={versions.items}
                  compact={density > 0 || versions.items.length > 4}
                  value={versions.value}
                  onChange={versions.onChange}
                />
              )}
            </Bar>
          </div>
        </div>
        {history?.items?.length > 1 && (
          <div className="coord-overlay-history">
            <HistoryScrubber history={history} />
          </div>
        )}
        <CameraControls
          className="coord-overlay-zoom"
          zoomStore={zoomStore}
          onZoom={(factor) => camera.current?.zoomBy(factor)}
          onReset={() => camera.current?.reset()}
          onFit={() => camera.current?.fit()}
        />
        <DiagramCanvas
          ref={camera}
          diagram={diagram}
          selected={folded ? null : state.selected}
          opened={folded ? null : opened}
          hovered={state.hovered}
          focusRequest={state.focusRequest}
          fitInsets={fitInsets}
          onSelect={onSelect}
          onZoom={zoomStore.set}
          onHover={state.hover}
          onClearHover={state.clearHover}
        />
        <SidePanel state={state} model={model} scenarios={scenarios} />
      </div>
    </Theme>
  );
}
