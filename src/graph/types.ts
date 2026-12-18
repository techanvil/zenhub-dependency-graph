// The issue data the graph is built from, as produced by `getGraphData`.
export interface GraphNodeData {
  id: string;
  parentIds: string[];
  title: string;
  body?: string;
  htmlUrl: string;
  assignees: string[];
  pipelineName: string;
  estimate?: number | string | null;
  sprints?: string[];
  isChosenSprint?: boolean;
  isNonEpicIssue?: boolean;
  zenhubIssueId?: string;
  repositoryGhId?: number;
}

export interface Point {
  x: number;
  y: number;
}

export type CoordinateOverrides = Record<string, Point>;

export type PipelineColors = Record<string, string>;

// See `appSettingDefaults` in src/constants.js.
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
