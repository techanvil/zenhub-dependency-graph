import type { ProviderMeta } from "../types";

/** The status of issues that aren't in the project, or have no status. */
export const NO_STATUS = "No status";

const closedStatus = "Closed";

export const githubMeta: ProviderMeta = {
  id: "github",
  name: "GitHub Projects",
  terms: {
    container: "project",
    containers: "projects",
    root: "parent issue",
    roots: "parent issues",
    status: "status",
    statuses: "statuses",
    iteration: "iteration",
    iterations: "iterations",
  },
  auth: {
    storageKey: "githubToken",
    label: "GitHub token",
    helpUrl: "https://github.com/settings/tokens",
    helpLabel: "Developer settings of your GitHub account",
  },
  // The project's own status colours are used (see `getStatuses`).
  defaultStatusColors: {
    [closedStatus]: "#7bb255",
    [NO_STATUS]: "#e2e2e2",
  },
  statusAbbreviations: {},
  closedStatus,
  getLayoutStorageKey: (root) => `coordinateOverrides-github-${root}`,
};
