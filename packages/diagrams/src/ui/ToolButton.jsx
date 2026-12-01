import { IconButton, Tooltip } from "@envsemble/envui";

/**
 * An icon-only button outside a bar, such as a panel's close: envUI's
 * IconButton, small and plain (ghost), with its name repeated as a tooltip.
 * Inside a bar, use Toolbar.Button. Other props reach the button.
 */
export function ToolButton({
  label,
  tooltip = label,
  icon,
  side = "bottom",
  ...props
}) {
  return (
    <Tooltip content={tooltip} side={side}>
      <IconButton
        {...props}
        aria-label={label}
        icon={icon}
        variant="ghost"
        size="sm"
      />
    </Tooltip>
  );
}
