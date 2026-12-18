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

export interface AppSettings {
  snapToGrid: boolean;
  showGrid: boolean;
  showIssueDetails: boolean;
  showIssueEstimates: boolean;
  showIssueSprints: boolean;
  showAncestorDependencies: boolean;
  showIssuePreviews: boolean;
  highlightRelatedIssues: boolean;
  [key: string]: unknown;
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
