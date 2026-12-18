import type { Provider } from "../types";
import { getPipelines, zenhubDependencyWriter } from "./api";
import { clearCache } from "./client";
import { getGraphData } from "./graph-data";
import { zenhubMeta } from "./meta";
import ZenhubScopePicker from "./ZenhubScopePicker";

export const zenhubProvider: Provider = {
  ...zenhubMeta,
  ScopePicker: ZenhubScopePicker,
  getGraphData,
  getStatuses: getPipelines,
  dependencies: zenhubDependencyWriter,
  clearCache,
};
