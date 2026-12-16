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
import { Bar, BarSurface } from "../ui/Bar";
import { ViewMenu } from "../ui/ViewMenu";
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
// captures by date and its proposals after them.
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
  // A proposal's change view folds as the proposal does, each package that
  // holds a change marked as changed.
  const overview = useMemo(() => {
    const own =
      view.diagram.folded ||
      plain?.views.find((v) => v.key === view.key)?.diagram.folded;
    if (!own || !review) return own || null;
    const changed = new Set();
    for (const n of view.diagram.nodes)
      if (isChanged(n.changeStatus)) changed.add(n.id);
    for (const e of view.diagram.edges)
      if (isChanged(e.changeStatus)) changed.add(e.source).add(e.target);
    return {
      ...own,
      nodes: own.nodes.map((n) =>
        (n.members || [n.id]).some((id) => changed.has(id))
          ? { ...n, changeStatus: "modified" }
          : n,
      ),
    };
  }, [view, plain, review]);
  const folded = foldShown ? overview : null;
  const diagram = folded || view.diagram;
  const { select, frame } = state;
  const onSelect = useCallback(
    (target) => {
      const box =
        target?.kind === "node" &&
        folded?.nodes.find((n) => n.id === target.id && n.members);
      if (!box) return select(target);
      setFoldShown(false);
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
  const toolsBefore =
    !!leading || showViews || !!changes || !!plain || !!scenarios || !!overview;
  const hasTools =
    !!leading || showViews || showVersions || !!plain || !!scenarios;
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
          {hasTools && (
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
                {changes?.controls()}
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
                {/* Last, so it keeps its place as the tools before it come
                    and go from one version to the next, and set apart
                    from them, so a pressed tool does not read as a
                    version. */}
                {showVersions && toolsBefore && <Toolbar.Separator />}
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
          )}
        </div>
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
