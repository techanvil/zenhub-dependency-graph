import {
  isAncestorOfNode,
  removeExternalIssues,
  removeStatusIssues,
  removeSelfContainedIssues,
} from "../graph/filters";
import { addDependency, removeDependency } from "../graph/graph-edits";
import type { GraphData, GraphNodeData } from "../graph/types";

type Edge = { sourceId: string; targetId: string };

export type PendingEdges = {
  creates: readonly Edge[];
  deletes: readonly Edge[];
};

export type DroppedEdit = Edge & {
  kind: "create" | "delete";
  reason: "hidden" | "cycle";
};

export type FilteredGraphData = {
  /** The filtered graph as it is in the service. */
  baseline: GraphData;
  /** The filtered graph with the unapplied edits made again on it. */
  current: GraphData;
  /** The unapplied edits that couldn't be made again. */
  droppedEdits: DroppedEdit[];
  /** Issues removed by each filter, for those that are on. */
  externalIssues?: readonly GraphNodeData[];
  selfContainedIssues?: readonly GraphNodeData[];
  hiddenIssues: GraphNodeData[];
};

/**
 * Makes unapplied edits again on a newly filtered graph. Those that can't be,
 * because they involve issues it no longer shows, or because issues it now
 * shows would make them form a cycle, are returned as dropped.
 */
export function replayPendingEdges(
  graphData: GraphData,
  { creates, deletes }: PendingEdges,
): { graphData: GraphData; dropped: DroppedEdit[] } {
  const ids = new Set(graphData.map(({ id }) => id));
  const isShown = ({ sourceId, targetId }: Edge) =>
    ids.has(sourceId) && ids.has(targetId);
  const dropped: DroppedEdit[] = [];
  let next = graphData;

  // Deletes first, so that a create isn't dropped for a cycle they'd break.
  deletes.forEach((edge) => {
    if (!isShown(edge)) {
      dropped.push({ kind: "delete", ...edge, reason: "hidden" });
      return;
    }

    next = removeDependency(next, edge.sourceId, edge.targetId);
  });

  creates.forEach((edge) => {
    const { sourceId, targetId } = edge;

    if (!isShown(edge)) {
      dropped.push({ kind: "create", ...edge, reason: "hidden" });
      return;
    }

    const target = next.find(({ id }) => id === targetId)!;
    if (target.parentIds.includes(sourceId)) {
      return;
    }

    // The edit was checked against the graph as it was filtered then, which
    // may have hidden a path from the target back to the source.
    if (isAncestorOfNode(sourceId, targetId, next)) {
      dropped.push({ kind: "create", ...edge, reason: "cycle" });
      return;
    }

    next = addDependency(next, sourceId, targetId);
  });

  return { graphData: next, dropped };
}

/**
 * Applies the display filters to fetched graph data, returning the graph to
 * show, with any unapplied edits made again on it, and the issues the filters
 * removed.
 */
export function filterGraphData(
  fetchedGraphData: GraphData,
  {
    showNonEpicIssues,
    showSelfContainedIssues,
  }: { showNonEpicIssues: boolean; showSelfContainedIssues: boolean },
  hiddenStatuses: Record<string, unknown>,
  pendingEdges: PendingEdges | null,
): FilteredGraphData {
  let graphData = fetchedGraphData;
  let externalIssues;
  let selfContainedIssues;
  const hiddenIssues: GraphNodeData[] = [];

  if (!showNonEpicIssues) {
    ({ graphData, removed: externalIssues } = removeExternalIssues(graphData));
  }

  if (!showSelfContainedIssues) {
    ({ graphData, removed: selfContainedIssues } =
      removeSelfContainedIssues(graphData));
  }

  Object.keys(hiddenStatuses).forEach((status) => {
    let removed;
    ({ graphData, removed } = removeStatusIssues(graphData, status));
    hiddenIssues.push(...removed);
  });

  // A fresh array each time, which `SVG` tells apart from a baseline set
  // once changes are applied to the service.
  const baseline = graphData === fetchedGraphData ? [...graphData] : graphData;

  // Both keep every dependency: hiding ancestor dependencies is only done for
  // display (see `displayedGraphDataAtom`), so pending changes are only edits.
  const { graphData: current, dropped } = pendingEdges
    ? replayPendingEdges(baseline, pendingEdges)
    : { graphData: baseline, dropped: [] };

  return {
    baseline,
    current,
    droppedEdits: dropped,
    externalIssues,
    selfContainedIssues,
    hiddenIssues,
  };
}
