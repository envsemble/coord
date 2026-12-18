import { forwardRef } from "react";
import { Button, Text, ThemeToggle, Toolbar } from "@envsemble/envui";
import {
  ExportMenu,
  downloadData,
  downloadPNG,
  downloadURL,
  exportScope,
} from "../ui/ExportMenu";
import { Bar, BarSurface } from "../ui/Bar";
import { ViewMenu } from "../ui/ViewMenu";
import { ViewSwitcher } from "../ui/ViewSwitcher";
import { CoordMark } from "../ui/CoordMark";
import { ProvenanceLabel } from "./ProvenanceBadge";
import { describeProvenance } from "./provenance";
import { AboutIcon, ArchiveIcon, CodeIcon, ImageIcon } from "../ui/icons";
import { svgToPNG } from "../canvas/diagramImage";

/** The standalone viewer's downloads, for its export menu. */
export function exportChoices({ exports, views, viewKey, theme, diagramURL }) {
  const sourceFile = `${exports.slug}.puml`;
  const scope = exportScope(views, viewKey);
  return [
    {
      key: "png-download",
      label: "PNG image",
      description: `${scope}, ${theme} theme, high resolution`,
      icon: <ImageIcon />,
      onSelect: () =>
        diagramURL &&
        downloadPNG(
          () => svgToPNG(diagramURL),
          `${exports.slug}-${viewKey}-${theme}.png`,
        ),
    },
    {
      key: "svg-download",
      label: "SVG image",
      description: `${scope}, ${theme} theme`,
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

// The standalone viewer's band, as the embedded panel's: with no host
// navigation, its start names the model and where it came from (the detail,
// such as the capture date, as the badge's tooltip); its end holds the
// diagram's tools, in words, then the offline file's own (theme, exports,
// about). The zoom stands alone in the canvas's bottom corner.
export const ViewerToolbar = forwardRef(function ViewerToolbar(
  {
    model,
    views,
    exports,
    viewKey,
    theme,
    diagramURL,
    scenariosOpen,
    aboutOpen,
    provenance,
    hasScenarios = false,
    viewOptions = [],
    density = 0,
    themeToggle = false,
    onView,
    onAbout,
    onScenarios,
  },
  ref,
) {
  const origin = describeProvenance(provenance);
  const hasTools =
    views.length > 1 || hasScenarios || viewOptions.some(Boolean);
  return (
    <header className="coord-overlay-top viewer-toolbar" ref={ref}>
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
      </div>
      <div className="coord-overlay-end">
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
            {hasScenarios && (
              <Toolbar.Item
                render={
                  <Button
                    variant="ghost"
                    id="scenarios-toggle"
                    aria-pressed={scenariosOpen}
                    aria-controls="side-panel"
                    onClick={onScenarios}
                  >
                    Model guide
                  </Button>
                }
              />
            )}
            <ViewMenu items={viewOptions} />
          </Bar>
        )}
        <Bar label="File" className="coord-bar-file">
          {themeToggle && (
            <Toolbar.Item render={<ThemeToggle id="theme-toggle" />} />
          )}
          <ExportMenu
            items={exportChoices({
              exports,
              views,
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
