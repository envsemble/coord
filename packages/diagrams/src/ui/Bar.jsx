import { Surface, Toolbar } from "@envsemble/envui";

/**
 * A bar floating over the diagram canvas: envUI's Toolbar of small controls
 * on a fully rounded Surface, as envUI's ViewControls example floats one over
 * a diagram, with every name shown at once as the pointer moves along it.
 * viewer.css gives every bar one height and envUI's popup fill and shadow.
 * Group controls with Toolbar.Group: groups part by space, not by rules.
 */
export function Bar({ label, className = "", children, ...props }) {
  return (
    <Surface
      radius="full"
      padding={1}
      render={<Toolbar.Root aria-label={label} size="sm" tooltipDelay={0} />}
      className={`coord-bar${className ? ` ${className}` : ""}`}
      {...props}
    >
      {children}
    </Surface>
  );
}

/** Content on a bar that is not a toolbar, such as the host's breadcrumbs. */
export function BarSurface({ className = "", children, ...props }) {
  return (
    <Surface
      radius="full"
      padding={1}
      className={`coord-bar${className ? ` ${className}` : ""}`}
      {...props}
    >
      {children}
    </Surface>
  );
}
