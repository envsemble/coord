import { ScenarioPanel } from "../scenarios/ScenarioPanel";
import { Panel } from "../ui/Panel";

/**
 * The pane beside the canvas: the scenarios that exemplify the model. `state`
 * is the viewer's (see useViewerState); it opens only from its own button on
 * the band. (A proposal's changes are the band's, in a popover.)
 */
export function SidePanel({ state, model, scenarios }) {
  const { panel, closePanel, hover, inspectScenario } = state;
  if (panel !== "scenarios") return null;
  return (
    <Panel
      id="side-panel"
      className="side-panel"
      open
      title="Understand the model"
      label="Model guide"
      closeLabel="Close the guide"
      onClose={closePanel}
      onPointerLeave={() => hover(null)}
    >
      <ScenarioPanel
        model={model}
        scenarios={scenarios}
        onInspect={inspectScenario}
      />
    </Panel>
  );
}
