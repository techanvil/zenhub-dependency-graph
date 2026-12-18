import type { Provider } from "../types";
import { getStatuses, githubDependencyWriter } from "./api";
import { clearCache } from "./client";
import { getGraphData } from "./graph-data";
import { githubMeta } from "./meta";
import GitHubScopePicker from "./GitHubScopePicker";

export const githubProvider: Provider = {
  ...githubMeta,
  ScopePicker: GitHubScopePicker,
  getGraphData,
  getStatuses,
  dependencies: githubDependencyWriter,
  clearCache,
};
