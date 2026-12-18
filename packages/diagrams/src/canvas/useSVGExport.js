import { useEffect, useState } from "react";
import { resolvedColours, themedSVG } from "./diagramImage";

const EMPTY_URLS = { diagramURL: undefined, backgroundURL: undefined };
const svgURL = (markup) =>
  URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));

// Theme colours are read from `scope` (an element inside the viewer's envUI
// Theme), which follows a theme change as soon as React commits it. `fade`
// fades what a proposal leaves unchanged in the canvas backdrop, as the live
// canvas does; the downloadable image stays complete.
export function useSVGExport(svgSource, theme, scope, fade = false) {
  const [urls, setURLs] = useState(EMPTY_URLS);
  useEffect(() => {
    const { drawing, image } = themedSVG(
      svgSource,
      resolvedColours(scope?.current || document.documentElement, svgSource),
      fade,
    );
    // A transparent drawing layer lets the world grid show through. The
    // downloadable SVG has an opaque theme-colored background.
    const backgroundURL = svgURL(drawing);
    const diagramURL = svgURL(image);
    setURLs({ diagramURL, backgroundURL, source: svgSource, theme, fade });
    return () => {
      URL.revokeObjectURL(diagramURL);
      URL.revokeObjectURL(backgroundURL);
    };
  }, [svgSource, theme, fade]);
  // A newly chosen view/theme must never briefly display the previous image.
  return urls.source === svgSource && urls.theme === theme && urls.fade === fade
    ? urls
    : EMPTY_URLS;
}
