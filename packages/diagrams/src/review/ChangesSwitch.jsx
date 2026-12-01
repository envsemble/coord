import { Toolbar } from "@envsemble/envui";
import { ChangeColorsIcon } from "../ui/icons";

/**
 * Whether a proposal shows its changes (what it adds, changes and removes, in
 * their colours) or the diagram as it is, plainly. Off, the Changes panel and
 * fading go with them; the family's shared layout keeps everything in place.
 * A toggle of the bar it sits on.
 */
export function ChangesSwitch({ shown, onChange }) {
  return (
    <Toolbar.Button
      label="Show changes"
      pressed={shown}
      icon={<ChangeColorsIcon />}
      onClick={() => onChange(!shown)}
    />
  );
}
