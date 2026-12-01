import { forwardRef } from "react";
import { Text, ThemeToggle, Toolbar } from "@envsemble/envui";
import { CameraControls } from "./CameraControls";
import { ExportMenu, downloadData, downloadURL } from "../ui/ExportMenu";
import { Bar, BarSurface } from "../ui/Bar";
import { ViewSwitcher } from "../ui/ViewSwitcher";
import { CoordMark } from "../ui/CoordMark";
import { ProvenanceLabel } from "./ProvenanceBadge";
import { describeProvenance } from "./provenance";
import {
  AboutIcon,
  ArchiveIcon,
  CodeIcon,
  ImageIcon,
  ScenariosIcon,
} from "../ui/icons";

/** The standalone viewer's downloads, for its export menu. */
export function exportChoices({ exports, viewKey, theme, diagramURL }) {
  const sourceFile = `${exports.slug}.puml`;
  return [
    {
      key: "svg-download",
      label: "SVG image",
      description: `This view, ${theme} theme`,
      icon: <ImageIcon />,
      onSelect: () =>
        diagramURL &&
        downloadURL(diagramURL, `${exports.slug}-${viewKey}-${theme}.svg`),
    },
    {
      key: "source-download",
      label: "PlantUML",
      description: "The diagram's source",
      icon: <CodeIcon />,
      onSelect: () => downloadData(exports.readText(sourceFile), sourceFile),
    },
    {
      key: "bundle-download",
      label: "Models ZIP",
      description: "Every export, with evidence and validation",
      icon: <ArchiveIcon />,
      onSelect: () =>
        downloadData(
          exports.bundle,
          `${exports.slug}-models.zip`,
          "application/zip",
        ),
    },
  ];
}

// The standalone viewer stands the same bars on the band as the embedded
// panel. With no host navigation, its first bar names the model and where it
// came from (the detail, such as the capture date, as the badge's tooltip);
// its offline-only controls (theme, exports, about) take a bar at the end.
export const ViewerToolbar = forwardRef(function ViewerToolbar(
  {
    model,
    views,
    exports,
    viewKey,
    theme,
    zoomStore,
    diagramURL,
    scenariosOpen,
    aboutOpen,
    reviewControls,
    provenance,
    hasScenarios = false,
    density = 0,
    themeToggle = false,
    onView,
    onAbout,
    onScenarios,
    onZoom,
    onReset,
    onFit,
  },
  ref,
) {
  const origin = describeProvenance(provenance);
  const hasTools = views.length > 1 || !!reviewControls || hasScenarios;
  return (
    <header
      className={`coord-overlay-top viewer-toolbar${density > 1 ? " tight" : ""}${density > 2 ? " tighter" : ""}`}
      ref={ref}
    >
      <div className="coord-overlay-start">
        <BarSurface className="coord-bar-identity">
          <span className="brand-mark">
            <CoordMark label="" />
          </span>
          <Text render={<span />} className="bar-title" title={model.title}>
            {model.title}
          </Text>
          {origin.kind !== "unknown" && (
            <span className="bar-provenance" title={origin.detail || undefined}>
              <ProvenanceLabel document={provenance} />
            </span>
          )}
        </BarSurface>
        {hasTools && (
          <Bar label="Diagram tools" className="coord-bar-tools">
            {views.length > 1 && (
              <ViewSwitcher
                items={views}
                value={viewKey}
                onChange={onView}
                compact={density > 0}
              />
            )}
            {reviewControls && (
              <Toolbar.Group aria-label="Changes" className="coord-bar-group">
                {reviewControls}
              </Toolbar.Group>
            )}
            {hasScenarios && (
              <Toolbar.Group aria-label="Model" className="coord-bar-group">
                <Toolbar.Button
                  id="scenarios-toggle"
                  label="Understand the model"
                  pressed={scenariosOpen}
                  aria-controls="side-panel"
                  icon={<ScenariosIcon />}
                  onClick={onScenarios}
                />
              </Toolbar.Group>
            )}
          </Bar>
        )}
      </div>
      <div className="coord-overlay-end">
        <CameraControls
          {...{ zoomStore, onZoom, onReset, onFit }}
          compact={density > 2}
        />
        <Bar label="File" className="coord-bar-file">
          {themeToggle && (
            <Toolbar.Item render={<ThemeToggle id="theme-toggle" />} />
          )}
          <ExportMenu
            items={exportChoices({
              exports,
              viewKey,
              theme,
              diagramURL,
            })}
          />
          <Toolbar.Button
            id="info"
            label="About and controls"
            aria-haspopup="dialog"
            aria-expanded={aboutOpen}
            icon={<AboutIcon />}
            onClick={onAbout}
          />
        </Bar>
      </div>
    </header>
  );
});
