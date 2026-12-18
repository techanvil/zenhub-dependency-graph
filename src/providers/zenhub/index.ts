import type { Provider } from "../types";
import { zenhubDependencyWriter } from "./api";
import { clearCache } from "./client";
import { getGraphData } from "./graph-data";
import { zenhubMeta } from "./meta";
import ZenhubScopePicker from "./ZenhubScopePicker";

export const zenhubProvider: Provider = {
  ...zenhubMeta,
  ScopePicker: ZenhubScopePicker,
  getGraphData,
  dependencies: zenhubDependencyWriter,
  clearCache,
};
