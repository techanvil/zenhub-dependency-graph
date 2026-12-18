import type { AppSettings } from "./graph/types";

export const appSettingDefaults: AppSettings = {
  snapToGrid: true,
  showGrid: false,
  showIssueDetails: false,
  showNonEpicIssues: false,
  showSelfContainedIssues: false,
  showIssueEstimates: true,
  showIssueSprints: true,
  showAncestorDependencies: false,
  showNonEpicBlockedIssues: false,
  showIssuePreviews: true,
  showClosedEpics: false,
  highlightRelatedIssues: true,
  animateGraphChanges: true,
  includeBackgroundWhenExporting: false,
};
