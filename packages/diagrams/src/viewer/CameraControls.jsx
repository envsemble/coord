import { useSyncExternalStore } from "react";
import { Button, Menu } from "@envsemble/envui";
import { FloatingSurface } from "../ui/Bar";
import { ExpandUpIcon } from "../ui/icons";

function ZoomMenu({ zoom, onZoom, onReset, onFit, fitLabel }) {
  return (
    <Menu.Root
      aria-label="Zoom"
      side="top"
      align="end"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          id="zoom-value"
          className="zoom-readout"
          end={<ExpandUpIcon />}
          aria-label={`Zoom, ${zoom}%`}
        >
          {zoom}%
        </Button>
      }
    >
      <Menu.Item shortcut="+" closeOnClick={false} onClick={() => onZoom(1.25)}>
        Zoom in
      </Menu.Item>
      <Menu.Item
        shortcut="−"
        closeOnClick={false}
        onClick={() => onZoom(1 / 1.25)}
      >
        Zoom out
      </Menu.Item>
      <Menu.Item onClick={onReset}>Zoom to 100%</Menu.Item>
      {fitLabel && (
        <Menu.Item shortcut="0" onClick={onFit}>
          {fitLabel}
        </Menu.Item>
      )}
    </Menu.Root>
  );
}

function ObservedZoomMenu({ store, ...props }) {
  const zoom = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  return <ZoomMenu zoom={zoom} {...props} />;
}

/**
 * The zoom control in the canvas's bottom corner: the zoom level alone, which
 * opens a menu to zoom in, out, to 100% and to fit, with their keys. The
 * wheel, a pinch and the keys zoom without it. `zoomStore` (subscribe,
 * getSnapshot) or `zoom` gives the level; `fitLabel` names fitting the whole,
 * or, null, leaves it out.
 */
export function CameraControls({
  zoom,
  zoomStore,
  onZoom,
  onReset,
  onFit,
  fitLabel = "Zoom to fit",
  className = "",
}) {
  const props = { onZoom, onReset, onFit, fitLabel };
  return (
    <FloatingSurface
      className={`camera-controls${className ? ` ${className}` : ""}`}
    >
      {zoomStore ? (
        <ObservedZoomMenu store={zoomStore} {...props} />
      ) : (
        <ZoomMenu zoom={zoom} {...props} />
      )}
    </FloatingSurface>
  );
}

/**
 * The zoom control on its own, for a host's canvas: inside a root of its own
 * that carries the viewer's styles (embedded.css's .coord-panel) without its
 * size. The host places it.
 */
export function ZoomControl(props) {
  return (
    <div className="coord-panel coord-inline">
      <CameraControls {...props} />
    </div>
  );
}
