import { useSyncExternalStore } from "react";
import { Button, Toolbar, Tooltip } from "@envsemble/envui";
import { Bar } from "../ui/Bar";
import { FitIcon, ZoomInIcon, ZoomOutIcon } from "../ui/icons";

// The zoom level as compact text: a quiet button that resets to 100%.
function ZoomReadout({ zoom, onReset }) {
  return (
    <Tooltip content="Reset to 100%" side="bottom" delay={0}>
      <Toolbar.Item
        render={
          <Button
            id="zoom-value"
            className="zoom-readout"
            aria-label={`Zoom ${zoom}%; reset to 100%`}
            onClick={onReset}
          >
            {zoom}%
          </Button>
        }
      />
    </Tooltip>
  );
}

function ObservedZoomReadout({ store, onReset }) {
  const zoom = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  return <ZoomReadout zoom={zoom} onReset={onReset} />;
}

/**
 * The zoom bar: zoom out, the zoom level (which resets to 100%), zoom in and
 * fit, as a bar of its own over the canvas. `compact` drops the step
 * buttons; wheel, pinch, the keyboard and the level still zoom.
 */
export function CameraControls({
  zoom,
  zoomStore,
  onZoom,
  onReset,
  onFit,
  compact = false,
}) {
  return (
    <Bar label="Zoom" className="coord-bar-zoom camera-controls">
      {!compact && (
        <Toolbar.Button
          id="zoom-out"
          label="Zoom out"
          shortcut="-"
          icon={<ZoomOutIcon />}
          onClick={() => onZoom(1 / 1.25)}
        />
      )}
      {zoomStore ? (
        <ObservedZoomReadout store={zoomStore} onReset={onReset} />
      ) : (
        <ZoomReadout zoom={zoom} onReset={onReset} />
      )}
      {!compact && (
        <Toolbar.Button
          id="zoom-in"
          label="Zoom in"
          shortcut="+"
          icon={<ZoomInIcon />}
          onClick={() => onZoom(1.25)}
        />
      )}
      <Toolbar.Button
        id="fit"
        label="Fit diagram"
        shortcut="0"
        icon={<FitIcon />}
        onClick={onFit}
      />
    </Bar>
  );
}
