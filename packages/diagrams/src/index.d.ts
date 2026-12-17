import type {
  ComponentType,
  ForwardRefExoticComponent,
  RefAttributes,
  ReactNode,
} from "react";
import type {
  DiagramScene,
  DiagramScenarios,
  ViewerPayload,
  ViewerModel,
  CaptureMetadata,
} from "../lib/index";
export type InspectionTarget = {
  kind: "node" | "edge" | "group";
  id: string;
} | null;
/** The standalone viewer of one payload, as the offline HTML file shows it. */
export const DiagramViewer: ComponentType<ViewerPayload>;
/**
 * The embeddable viewer. Its root is an envUI `Theme` driven by `theme`
 * (default "dark"); the envUI components it uses bring their own
 * styles through the host's bundler, and hosts load
 * `@envsemble/coord-diagrams/embedded.css`. Giving it another payload of the
 * same `family` (members laid out together by `prepareDiagrams`) switches
 * in place: the camera, the view and the selection stay.
 */
export const DiagramPanel: ComponentType<{
  payload: ViewerPayload;
  theme?: "dark" | "light";
  focus?: InspectionTarget | { kind: "view"; id: string };
  /** Host content rendered at the start of the diagram's tools bar, at the top left (e.g. a family's layer marker). */
  leading?: ReactNode;
  /**
   * The host's own navigation (such as its breadcrumbs), on a bar of its own
   * first at the top left, on one band with the diagram's tools and zoom; it
   * gives way (ending in an ellipsis) when the band is short of room.
   */
  sections?: ReactNode;
  /**
   * The versions of the diagram the host switches between (its captures by
   * date, then its proposals), shown as a Version control on the band when
   * there are two or more; `onChange` is called with the chosen one's key.
   */
  versions?: {
    items: { key: string; label: string }[];
    value: string;
    onChange(key: string): void;
  } | null;
  /**
   * The model's history across the host's work: its versions in time (the
   * captures of what it was drawn from, each followed by the proposals over
   * it), shown as a slider along the canvas's bottom when there are two or
   * more, to scrub through them; `onChange` is called with the key moved to,
   * as often as the slider moves.
   */
  history?: {
    items: { key: string; label: string }[];
    value: string;
    onChange(key: string): void;
  } | null;
}>;
/** How many changes a proposal's payload lists, as the band's summary of them counts them; null for other payloads. */
export function changeCount(
  payload: ViewerPayload | null | undefined,
): number | null;
/** The Coord mark: the connected A on its dark tile, in fixed colours. Pass `label=""` when adjacent text already names Coord. */
export const CoordMark: ComponentType<{ size?: number; label?: string }>;
/** The fields of a viewer model's `document` that tell where it came from. */
export type ProvenanceSource = Partial<
  Pick<
    NonNullable<ViewerModel["document"]>,
    "profile" | "state" | "baselineId" | "captureId"
  >
> & {
  snapshots?: { id: string; capture: CaptureMetadata }[];
};
export interface Provenance {
  kind: "generated" | "proposal" | "authored" | "unknown";
  /** "Generated from code", "Generated from database", "Agent proposal" or "Agent-authored". */
  label: string;
  /** Human-readable source, capture date and coverage, e.g. "TypeScript · shop · captured Oct 8, 2026 · complete coverage". */
  detail: string;
  /** envUI Badge tone: generated "primary", proposal "accent", authored "success", unknown "neutral". */
  tone: "primary" | "accent" | "success" | "neutral";
}
/** Accepts a viewer model's `document` metadata. */
export function describeProvenance(
  document: ProvenanceSource | null | undefined,
): Provenance;
/** Formats an ISO timestamp as "Oct 8, 2026" in UTC; returns "" when invalid. */
export function formatCaptureDate(value: string | null | undefined): string;
/** Provenance label and detail line, styled by the viewer CSS. */
export const ProvenanceBadge: ComponentType<{
  document: ProvenanceSource | null | undefined;
  className?: string;
}>;
export const ViewerErrorBoundary: ComponentType<{
  children?: ReactNode;
  resetKey?: string;
}>;
export type FitInsets = Partial<
  Record<"top" | "right" | "bottom" | "left", number>
> & {
  obstacles?: { left: number; top: number; right: number; bottom: number }[];
};
export interface CameraControls {
  fit(): void;
  reset(): void;
  zoomBy(factor: number): void;
  revealNode(id: string): void;
}
export const DiagramCanvas: ForwardRefExoticComponent<
  {
    diagram: DiagramScene;
    selected: InspectionTarget;
    hovered: InspectionTarget;
    focusRequest?: { id: string } | null;
    /** Transparent, theme-matched SVG image of this immutable scene. */
    backgroundURL?: string;
    /** Canvas edges covered by floating UI; fit avoids them. Reveal pans a
     * selected node out from under `obstacles` (canvas-relative rectangles). */
    fitInsets?: FitInsets | ((canvas: HTMLElement) => FitInsets | null);
    onSelect(target: InspectionTarget): void;
    onZoom(zoom: number): void;
    onHover(target: InspectionTarget): void;
    onClearHover(): void;
  } & RefAttributes<CameraControls>
>;
export const UMLDiagram: ComponentType<{
  diagram: DiagramScene;
  active?: InspectionTarget;
  selected?: InspectionTarget;
  handlers?: Record<string, (...args: any[]) => void>;
  backgroundURL?: string;
}>;
export const UMLNode: ComponentType<Record<string, unknown>>;
export const UMLRelation: ComponentType<Record<string, unknown>>;
export const UMLGeneralizationGroup: ComponentType<Record<string, unknown>>;
/**
 * The scenarios that exemplify a class diagram (`scenarios`, from the
 * payload), each assessed. Renders nothing without any.
 */
export const ScenarioPanel: ComponentType<{
  model: ViewerModel;
  scenarios?: DiagramScenarios | null;
  onInspect(id: string): void;
}>;
/**
 * The zoom control of the canvas's bottom corner: the zoom level, which opens
 * a menu to zoom in, out, to 100% and to fit. Give the level as `zoom`, or a
 * store to follow (`zoomStore`). Load `@envsemble/coord-diagrams/embedded.css`;
 * the host places the control.
 */
export const ZoomControl: ComponentType<{
  zoom?: number;
  zoomStore?: {
    subscribe(listener: () => void): () => void;
    getSnapshot(): number;
  };
  onZoom(factor: number): void;
  onReset(): void;
  /** Fitting the whole: without it, the menu offers no Zoom to fit. */
  onFit?(): void;
  className?: string;
}>;
