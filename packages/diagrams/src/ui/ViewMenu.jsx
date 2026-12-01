import { Button, Menu, Toolbar } from "@envsemble/envui";
import { ExpandIcon } from "./icons";

/**
 * The diagram's view options, in words, behind one View button on the band:
 * whether a proposal shows its changes and fades what stays, and laying the
 * diagram out again. `items` are { key, label, checked?, onChange?, onSelect? };
 * a checked item is a check box, the others actions. Nothing to offer, no
 * button.
 */
export function ViewMenu({ items }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  const checks = shown.filter((item) => item.onChange);
  const actions = shown.filter((item) => !item.onChange);
  return (
    <Toolbar.Item
      render={
        <Menu.Root
          aria-label="View"
          trigger={
            <Button variant="ghost" end={<ExpandIcon />} className="view-menu">
              View
            </Button>
          }
        >
          {checks.map((item) => (
            <Menu.CheckboxItem
              key={item.key}
              checked={item.checked}
              onCheckedChange={item.onChange}
            >
              {item.label}
            </Menu.CheckboxItem>
          ))}
          {checks.length > 0 && actions.length > 0 && <Menu.Separator />}
          {actions.map((item) => (
            <Menu.Item key={item.key} onClick={item.onSelect}>
              {item.label}
            </Menu.Item>
          ))}
        </Menu.Root>
      }
    />
  );
}
