import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { UMLDiagram } from "./UMLDiagram";

/**
 * A diagram's SVG markup as the export draws it (lib/render/renderSVG.cjs):
 * the same component, with nothing hovered or selected, rendered apart from
 * the live canvas.
 */
export function diagramMarkup(diagram) {
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<UMLDiagram diagram={diagram} />));
    // As XML, which is how the export reads it back (HTML would write a
    // non-breaking space as &nbsp;, which XML does not know).
    return new XMLSerializer().serializeToString(host.firstElementChild);
  } finally {
    root.unmount();
  }
}
