import { useSyncExternalStore } from "react";
import { Button, Menu, Surface } from "@envsemble/envui";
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
 * The zoom control in the canvas's bottom corner (also a host's, as
 * ZoomControl: it carries its own styles, `.coord-zoom`, and the host places
 * it): the zoom level alone, which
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
    <Surface
      radius="full"
      padding={1}
      className={`coord-zoom camera-controls${className ? ` ${className}` : ""}`}
    >
      {zoomStore ? (
        <ObservedZoomMenu store={zoomStore} {...props} />
      ) : (
        <ZoomMenu zoom={zoom} {...props} />
      )}
    </Surface>
  );
}
