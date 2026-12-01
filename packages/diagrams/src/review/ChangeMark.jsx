import { CHANGE_LABELS, changeGlyph } from "./changes";

/** The change's status as its glyph, +, ~ or −, in the change's colour: no badge, no fill. */
export function ChangeMark({ status }) {
  if (!CHANGE_LABELS[status]) return null;
  return (
    <span className="change-mark" data-change={status} aria-hidden="true">
      {changeGlyph(status)}
    </span>
  );
}
