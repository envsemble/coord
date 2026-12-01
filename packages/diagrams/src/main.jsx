import { createRoot } from "react-dom/client";
import { ThemePreferenceProvider } from "@envsemble/envui";
import { useStoredThemePreference } from "@envsemble/envui/theme-storage";
import { DiagramViewer } from "./viewer/DiagramViewer";
import { ViewerErrorBoundary } from "./viewer/ViewerErrorBoundary";

// The offline file has no host, so it keeps its own theme: the stored choice
// (key shared with the startup script in buildViewer) or the system theme.
// Its selection is envUI's neutral one, as in the app: blue is for links.
const themeStorage = { storageKey: "coord-theme" };

function Themed({ children }) {
  const storedTheme = useStoredThemePreference(themeStorage);
  return (
    <ThemePreferenceProvider {...storedTheme} className="coord-page">
      {children}
    </ThemePreferenceProvider>
  );
}

createRoot(document.getElementById("root")).render(
  <Themed>
    <ViewerErrorBoundary>
      <DiagramViewer
        model={MODEL}
        views={VIEWS}
        exports={EXPORTS}
        comparison={typeof COMPARISON === "undefined" ? undefined : COMPARISON}
        scenarios={typeof SCENARIOS === "undefined" ? undefined : SCENARIOS}
      />
    </ViewerErrorBoundary>
  </Themed>,
);
