import { Surface, Toolbar } from "@envsemble/envui";

/**
 * A row of controls on the band along the canvas's top: envUI's Toolbar of
 * small controls, with no surface of its own, as a page header's controls
 * stand. The band's soft fade (viewer.css) keeps them legible over the
 * diagram. Group controls with Toolbar.Group: groups part by space.
 */
export function Bar({ label, className = "", children, ...props }) {
  return (
    <Toolbar.Root
      aria-label={label}
      size="sm"
      tooltipDelay={0}
      className={`coord-bar${className ? ` ${className}` : ""}`}
      {...props}
    >
      {children}
    </Toolbar.Root>
  );
}

/** Content on the band that is not a toolbar, such as the host's breadcrumbs. */
export function BarSurface({ className = "", children, ...props }) {
  return (
    <div className={`coord-bar${className ? ` ${className}` : ""}`} {...props}>
      {children}
    </div>
  );
}

/**
 * Something floating over the canvas on a surface of its own, as envUI's
 * popups float: the zoom control in the canvas's corner.
 */
export function FloatingSurface({ className = "", children, ...props }) {
  return (
    <Surface
      radius="full"
      padding={1}
      className={`coord-float${className ? ` ${className}` : ""}`}
      {...props}
    >
      {children}
    </Surface>
  );
}
