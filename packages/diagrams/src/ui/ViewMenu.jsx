import { Button, Menu, Toolbar } from "@envsemble/envui";
import { ExpandIcon } from "./icons";

/**
 * The diagram's view options, in words, at the band's end: whether a proposal
 * shows its changes and fades what stays, and laying the diagram out again.
 * `items` are { key, label, checked?, onChange?, onSelect? }; one with
 * `onChange` is a check box, the others actions. Several sit behind one View
 * menu; a single one is a button of its own (a pressed toggle for a check
 * box); none, nothing.
 */
export function ViewMenu({ items }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  if (shown.length === 1) {
    const [item] = shown;
    return (
      <Toolbar.Item
        render={
          <Button
            variant="ghost"
            aria-pressed={item.onChange ? !!item.checked : undefined}
            onClick={() =>
              item.onChange ? item.onChange(!item.checked) : item.onSelect()
            }
          >
            {item.label}
          </Button>
        }
      />
    );
  }
  const checks = shown.filter((item) => item.onChange);
  const actions = shown.filter((item) => !item.onChange);
  return (
    <Menu.Root
      aria-label="View"
      trigger={
        <Toolbar.Item
          render={
            <Button variant="ghost" end={<ExpandIcon />} className="view-menu">
              View
            </Button>
          }
        />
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
  );
}
