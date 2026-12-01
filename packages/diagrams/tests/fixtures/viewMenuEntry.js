import { createElement } from "react";
import { Toolbar } from "@envsemble/envui";
import { ViewMenu as Menu } from "../../src/ui/ViewMenu";

// The View menu as the band holds it: inside a toolbar.
export function ViewMenu(props) {
  return createElement(
    Toolbar.Root,
    { "aria-label": "Diagram tools" },
    createElement(Menu, props),
  );
}
export { CameraControls as ZoomControl } from "../../src/viewer/CameraControls";
