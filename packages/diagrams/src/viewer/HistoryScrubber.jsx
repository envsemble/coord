import { Slider, Surface } from "@envsemble/envui";

/**
 * A model's history along the canvas's bottom: its versions in time, the
 * captures of what it was drawn from and the proposals over them, as the
 * steps of a slider. Dragging along it, pressing it or the arrow keys show
 * each version in turn, in place.
 *
 * `history`: `{ items: [{ key, label }], value, onChange(key) }`, the items
 * in time and `value` the key shown.
 */
export function HistoryScrubber({ history, className = "" }) {
  const { items, value, onChange } = history;
  const at = Math.max(
    0,
    items.findIndex((item) => item.key === value),
  );
  return (
    <Surface
      radius="sm"
      padding={1}
      className={`coord-zoom coord-history${className ? ` ${className}` : ""}`}
    >
      <Slider
        label="History"
        min={0}
        max={items.length - 1}
        step={1}
        largeStep={1}
        value={at}
        onValueChange={(index) => {
          const item = items[index];
          if (item && item.key !== value) onChange(item.key);
        }}
        formatValue={(index) => items[index]?.label ?? ""}
      />
    </Surface>
  );
}
