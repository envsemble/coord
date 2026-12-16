import { useEffect, useState } from "react";
import initialPayload from "virtual:coord/model";
import { useThemePreference } from "@envsemble/envui";
import { DiagramViewer } from "../src/viewer/DiagramViewer";
import { DiagramPanel } from "../src/viewer/DiagramPanel";
import { ViewerErrorBoundary } from "../src/viewer/ViewerErrorBoundary";

// The page's address names the diagram a folder shows (`#model-after.puml`),
// so a link or a screenshot script can open one.
const hashPath = () => decodeURIComponent(window.location.hash.slice(1));

/**
 * A family's versions as the app lists them: its captures by date, then its
 * proposals, each named in a word or two.
 */
function versionsOf(family) {
  const captures = family
    .filter((d) => d.role === "capture")
    .sort((a, b) => (a.capturedAt ?? "").localeCompare(b.capturedAt ?? ""));
  const proposals = family.filter((d) => d.role !== "capture");
  const day = (d) =>
    new Date(d.capturedAt).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  // The first capture is "Captured"; a later one is dated, with its time
  // when another later capture has that date too.
  const later = captures.slice(1);
  const date = (d) =>
    d === captures[0] || !d.capturedAt
      ? "Captured"
      : later.filter((c) => c.capturedAt && day(c) === day(d)).length > 1
        ? new Date(d.capturedAt).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })
        : day(d);
  // Later captures of one minute: told apart by their files' names, or else
  // counted in order.
  const seen = new Map();
  const stem = (d) => d.path.replace(/^.*\//, "").replace(/\.[^.]*$/, "");
  const counted = (d) => {
    const label = date(d);
    const twins = captures.filter(
      (c) => c !== captures[0] && date(c) === label,
    );
    if (twins.length < 2) return label;
    const named = apart(twins.map(stem));
    if (named) return `${label} · ${named[twins.indexOf(d)]}`;
    const count = (seen.get(label) || 0) + 1;
    seen.set(label, count);
    return `${label} · ${count}`;
  };
  const told = apart(proposals.map((d) => d.title || d.path));
  return [
    ...captures.map((d) => ({ key: d.path, label: counted(d) })),
    ...proposals.map((d, i) => ({
      key: d.path,
      label:
        proposals.length > 1 ? (told?.[i] ?? `Proposal ${i + 1}`) : "Proposal",
    })),
  ];
}

// As the app tells proposals apart (app/src/diagrams/layers.ts): each title
// less the words all begin and end with.
function apart(titles) {
  if (titles.length < 2) return null;
  const words = titles.map((t) => t.trim().split(/\s+/));
  const shortest = Math.min(...words.map((w) => w.length));
  const same = (at) =>
    words.every((w) => at(w).toLowerCase() === at(words[0]).toLowerCase());
  let head = 0;
  while (head < shortest && same((w) => w[head])) head++;
  let tail = 0;
  while (tail < shortest - head && same((w) => w[w.length - 1 - tail])) tail++;
  const rest = words.map((w) => w.slice(head, w.length - tail).join(" "));
  if (
    rest.some((r) => !r || r.length > 24) ||
    new Set(rest.map((r) => r.toLowerCase())).size < rest.length
  )
    return null;
  return rest.map((r) => r[0].toUpperCase() + r.slice(1));
}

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
        versions={{
          items: versionsOf(family),
          value: shown,
          onChange: (next) => {
            window.location.hash = encodeURIComponent(next);
          },
        }}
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
