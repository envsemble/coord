import { useCallback } from "react";

// The band and the docked panel cover parts of the full-bleed canvas. This
// hook reports the covered edges so camera fit and reveal use the visible
// area.
export function useOverlayInsets(viewerRef) {
  // The camera fits during its own layout effect, before this component's ref
  // is attached, so it passes the canvas whose parent is the viewer.
  return useCallback(
    (canvas) => {
      const viewer = viewerRef.current || canvas?.parentElement;
      if (!viewer) return null;
      const box = viewer.getBoundingClientRect();
      const edge = (selector) =>
        viewer.querySelector(selector)?.getBoundingClientRect();
      const top = edge(":scope > .coord-overlay-top");
      const inspector = edge(":scope > .side-panel.open");
      const history = edge(":scope > .coord-overlay-history");
      return {
        top: top ? Math.max(0, top.bottom - box.top) : 0,
        bottom: history ? Math.max(0, box.bottom - history.top) : 0,
        left: 0,
        // A full-width inspector on narrow panels covers the diagram anyway.
        right:
          inspector && inspector.width < box.width * 0.6
            ? Math.max(0, box.right - inspector.left)
            : 0,
        // Panels that may cover a selected node, in canvas coordinates.
        obstacles:
          inspector && inspector.width < box.width * 0.6
            ? [
                {
                  left: inspector.left - box.left,
                  top: inspector.top - box.top,
                  right: inspector.right - box.left,
                  bottom: inspector.bottom - box.top,
                },
              ]
            : [],
      };
    },
    [viewerRef],
  );
}
