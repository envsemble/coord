import { Badge } from "@envsemble/envui";
import { CHANGE_LABELS, changeGlyph } from "./changes";

/** The change's status as a small count badge in its change colour: +, ~ or −. */
export function ChangeMark({ status }) {
  if (!CHANGE_LABELS[status]) return null;
  return (
    <Badge
      count={changeGlyph(status)}
      className="change-mark"
      data-change={status}
      aria-hidden="true"
    />
  );
}
