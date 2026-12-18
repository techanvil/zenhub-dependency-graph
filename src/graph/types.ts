// The issue data the graph is built from, as produced by a provider's
// `getGraphData` (see src/providers/types.ts). It's never changed in place:
// every step that changes it returns new data.
export interface GraphNodeData {
  /**
   * Identifies the issue within its graph. It's opaque: only the provider
   * that made it knows how it's built, so it's never parsed or shown. It
   * keys saved positions, so a provider mustn't change how it builds them.
   */
  readonly id: string;
  /** How the issue is referred to on screen, e.g. its number. */
  readonly displayId: string;
  /** The ids of the issues blocking this one. */
  readonly parentIds: readonly string[];
  readonly title: string;
  readonly body?: string;
  readonly htmlUrl: string;
  readonly assignees: readonly string[];
  /** The issue's workflow status, e.g. a Zenhub pipeline. */
  readonly status: string;
  readonly isClosed?: boolean;
  readonly estimate?: number | string | null;
  /** The iterations the issue is in, e.g. Zenhub sprints. */
  readonly iterations?: readonly string[];
  readonly isInChosenIteration?: boolean;
  /**
   * Whether the issue is outside the root issue (e.g. the epic), and only
   * shown because of its dependencies.
   */
  readonly isExternal?: boolean;
  /**
   * What the provider needs to refer to the issue when writing to it. Only
   * the provider that made it knows what it is.
   */
  readonly ref?: unknown;
}

export type GraphData = readonly GraphNodeData[];

export interface Point {
  x: number;
  y: number;
}

export type CoordinateOverrides = Record<string, Point>;

/** Colours by status name. */
export type StatusColors = Record<string, string>;

/** Abbreviations by status name. */
export type StatusAbbreviations = Record<string, string>;

// See `appSettingDefaults` in src/constants.ts.
export interface AppSettings {
  snapToGrid: boolean;
  showGrid: boolean;
  showIssueDetails: boolean;
  showNonEpicIssues: boolean;
  showSelfContainedIssues: boolean;
  showIssueEstimates: boolean;
  showIssueSprints: boolean;
  showAncestorDependencies: boolean;
  showNonEpicBlockedIssues: boolean;
  showIssuePreviews: boolean;
  showClosedEpics: boolean;
  highlightRelatedIssues: boolean;
  animateGraphChanges: boolean;
  includeBackgroundWhenExporting: boolean;
}

export interface GraphDimensions {
  rectWidth: number;
  rectHeight: number;
  nodeWidth: number;
  nodeHeight: number;
  arrowSize: number;
  gridWidth: number;
  gridHeight: number;
}
