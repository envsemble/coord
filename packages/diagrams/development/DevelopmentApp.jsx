import { useEffect, useState } from "react";
import initialPayload from "virtual:coord/model";
import { useThemePreference } from "@envsemble/envui";
import { DiagramViewer } from "../src/viewer/DiagramViewer";
import { DiagramPanel } from "../src/viewer/DiagramPanel";
import { ViewerErrorBoundary } from "../src/viewer/ViewerErrorBoundary";

// The page's address names the diagram a folder shows (`#model-after.puml`),
// so a link or a screenshot script can open one.
const hashPath = () => decodeURIComponent(window.location.hash.slice(1));

/** A work folder's diagrams, shown in the panel the app shows them in. */
function FolderApp({ folder }) {
  const { theme } = useThemePreference();
  const [path, setPath] = useState(hashPath);
  useEffect(() => {
    const changed = () => setPath(hashPath());
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  const shown = folder.payloads[path]
    ? path
    : folder.diagrams.find((d) => folder.payloads[d.path])?.path;
  const entry = folder.diagrams.find((d) => d.path === shown);
  const family = entry?.family
    ? folder.diagrams.filter((d) => d.family === entry.family && d.valid)
    : [];
  useEffect(() => {
    document.title = `${entry?.title ?? folder.name} | Coord · Development`;
  }, [entry?.title, folder.name]);
  if (!shown) return <p>No diagrams in {folder.name}.</p>;
  return (
    <ViewerErrorBoundary>
      <DiagramPanel
        payload={folder.payloads[shown]}
        theme={theme}
        layers={family.map((d) => ({
          path: d.path,
          title: d.title,
          kind: d.role === "capture" ? "capture" : "proposal",
          date: d.capturedAt,
        }))}
        layer={shown}
        onLayer={(next) => {
          window.location.hash = encodeURIComponent(next);
        }}
        layerPayload={(next) => folder.payloads[next]}
        sections={<span className="development-folder">{entry.title}</span>}
      />
    </ViewerErrorBoundary>
  );
}

export function DevelopmentApp() {
  const [payload, setPayload] = useState(initialPayload);
  useEffect(() => {
    if (payload.model)
      document.title = `${payload.model.title} | Coord · Development`;
  }, [payload.model?.title]);
  useEffect(() => {
    if (!import.meta.hot) return;
    const update = (next) => setPayload(next);
    import.meta.hot.on("coord:model-update", update);
    return () => import.meta.hot.off("coord:model-update", update);
  }, []);
  if (payload.folder) return <FolderApp folder={payload.folder} />;
  return (
    <ViewerErrorBoundary>
      <DiagramViewer {...payload} />
    </ViewerErrorBoundary>
  );
}
