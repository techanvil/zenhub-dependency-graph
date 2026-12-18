// The issue data the graph is built from, as produced by `getGraphData`. It's
// never changed in place: every step that changes it returns new data.
export interface GraphNodeData {
  readonly id: string;
  readonly parentIds: readonly string[];
  readonly title: string;
  readonly body?: string;
  readonly htmlUrl: string;
  readonly assignees: readonly string[];
  readonly pipelineName: string;
  readonly estimate?: number | string | null;
  readonly sprints?: readonly string[];
  readonly isChosenSprint?: boolean;
  readonly isNonEpicIssue?: boolean;
  readonly zenhubIssueId?: string;
  readonly repositoryGhId?: number;
}

export type GraphData = readonly GraphNodeData[];

export interface Point {
  x: number;
  y: number;
}

export type CoordinateOverrides = Record<string, Point>;

export type PipelineColors = Record<string, string>;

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
