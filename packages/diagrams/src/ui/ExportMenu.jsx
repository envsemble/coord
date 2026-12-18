import { Button, Menu, Toolbar } from "@envsemble/envui";
import { DownloadIcon, ExpandIcon } from "./icons";

/** Starts a download of a URL (such as a blob URL) under a file name. */
export function downloadURL(href, filename) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}

/** Downloads text or bytes held in memory. */
export function downloadData(
  data,
  filename,
  type = "text/plain;charset=utf-8",
) {
  const href = URL.createObjectURL(new Blob([data], { type }));
  downloadURL(href, filename);
  // The browser reads the blob after the click returns.
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** What an image export draws: the whole diagram, or the whole of the view shown when it has several. */
export function exportScope(views, viewKey) {
  const view = views?.length > 1 && views.find((v) => v.key === viewKey);
  return view ? `${view.label}, in full` : "The whole diagram";
}

/** Downloads the PNG `draw` makes (a promise of its Blob) once it is drawn. */
export async function downloadPNG(draw, filename) {
  try {
    downloadData(await draw(), filename, "image/png");
  } catch (error) {
    console.error("The PNG could not be exported.", error);
  }
}

/**
 * A diagram's downloads, a menu: `{ key, label, description, icon, onSelect }`
 * items, each icon at the start of its row. Its trigger is the standalone
 * viewer's download icon on its File bar, or, `inWords`, an Export button
 * among the embedded panel's tools, as its View menu.
 */
export function ExportMenu({ items, inWords = false }) {
  return (
    <Menu.Root
      aria-label="Export"
      trigger={
        inWords ? (
          <Toolbar.Item
            render={
              <Button variant="ghost" end={<ExpandIcon />}>
                Export
              </Button>
            }
          />
        ) : (
          <Toolbar.Button id="export" label="Export" icon={<DownloadIcon />} />
        )
      }
    >
      {items.map((item) => (
        <Menu.Item
          key={item.key}
          className={item.key}
          start={item.icon}
          description={item.description}
          onClick={item.onSelect}
        >
          {item.label}
        </Menu.Item>
      ))}
    </Menu.Root>
  );
}
