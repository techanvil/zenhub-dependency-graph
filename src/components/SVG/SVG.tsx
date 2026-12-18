/**
 * External dependencies
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  Box,
  HStack,
  Spinner,
  Text,
  useColorModeValue,
  useToast,
} from "@chakra-ui/react";

/**
 * Internal dependencies
 */
import Graph from "../../graph/Graph";
import { getGraphData } from "../../providers/zenhub/graph-data";
import { computePendingDependencyOps } from "../../data/dependency-changes";
import {
  filterGraphData,
  type DroppedEdit,
  type PendingEdges,
} from "../../data/filter-graph-data";
import { isEmpty } from "../../utils/common";
import {
  APIKeyAtom,
  appSettingsAtom,
  baselineGraphDataAtom,
  currentGraphDataAtom,
  epicAtom,
  focusedIssueIdAtom,
  hiddenIssuesAtom,
  nonEpicIssuesAtom,
  pipelineHiddenAtom,
  selfContainedIssuesAtom,
  sprintAtom,
  store,
  workspaceAtom,
} from "../../store/atoms";
import IssuePreviewPopup from "../IssuePreviewPopup/IssuePreviewPopup";
import SelectionCountPill from "../SelectionCountPill/SelectionCountPill";
import type { GraphData } from "../../graph/types";

function LoadingIndicator() {
  const bg = useColorModeValue("white", "gray.800");
  const borderColor = useColorModeValue("gray.300", "gray.600");

  return (
    <HStack
      position="absolute"
      top="16px"
      left="50%"
      transform="translateX(-50%)"
      px="3"
      py="1"
      bg={bg}
      border="1px solid"
      borderColor={borderColor}
      borderRadius="full"
      boxShadow="md"
      fontSize="small"
      role="status"
    >
      {/* Decorative: the text says it. */}
      <Spinner size="xs" aria-hidden="true" label="" />
      <Text>Loading...</Text>
    </HStack>
  );
}

/**
 * The dependency edits made to the graph on show that haven't been applied
 * to Zenhub yet, as the edges they create and delete.
 */
function getPendingEdges(): PendingEdges | null {
  const baseline = store.get(baselineGraphDataAtom);
  const current = store.get(currentGraphDataAtom);

  if (!baseline || !current) {
    return null;
  }

  const { creates, deletes } = computePendingDependencyOps(baseline, current);

  return creates.length || deletes.length ? { creates, deletes } : null;
}

/**
 * Says which unapplied edits were dropped, and why. Pending changes are
 * worked out from the graph, not kept as edits, so other changes made with
 * a dropped one (e.g. the removal half of a retarget) are kept: naming each
 * one lets the user see what's left.
 */
function DroppedEditsDescription({
  dropped,
}: {
  dropped: readonly DroppedEdit[];
}) {
  return (
    <>
      <Box as="ul" pl="4">
        {dropped.map(({ kind, sourceId, targetId, reason }) => (
          <li key={`${kind}:${sourceId}->${targetId}`}>
            {kind === "create" ? "Adding" : "Removing"} #{sourceId} blocks #
            {targetId}:{" "}
            {reason === "cycle"
              ? "it would make a cycle with dependencies now shown"
              : "it involves an issue that's now hidden"}
          </li>
        ))}
      </Box>
      <Text mt="1">Other pending changes are kept.</Text>
    </>
  );
}

export default function SVG() {
  const [loading, setLoading] = useState(false);
  // Bumped to fetch the graph again.
  const [fetchCount, setFetchCount] = useState(0);
  // The epic of the graph on screen, which lags behind the selected epic while
  // a new one loads.
  const [graphEpic, setGraphEpic] = useState<number | "" | null>(null);

  const setNonEpicIssues = useSetAtom(nonEpicIssuesAtom);
  const setSelfContainedIssues = useSetAtom(selfContainedIssuesAtom);
  const setHiddenIssues = useSetAtom(hiddenIssuesAtom);
  const setCurrentGraphData = useSetAtom(currentGraphDataAtom);
  const setBaselineGraphData = useSetAtom(baselineGraphDataAtom);
  const setFocusedIssueId = useSetAtom(focusedIssueIdAtom);

  const APIKey = useAtomValue(APIKeyAtom);
  const appSettings = useAtomValue(appSettingsAtom);
  const workspace = useAtomValue(workspaceAtom);
  const epic = useAtomValue(epicAtom);
  const sprint = useAtomValue(sprintAtom);
  const pipelineHidden = useAtomValue(pipelineHiddenAtom);

  // Settings fall into three groups. This one changes what's fetched...
  const { showNonEpicBlockedIssues } = appSettings;
  // ...these filter what was fetched, so changing them doesn't need a fetch...
  const { showNonEpicIssues, showSelfContainedIssues } = appSettings;
  // ...and the rest only change how the graph is drawn, which `Graph` handles,
  // including whether ancestor dependencies are shown.

  const filterSettingsRef = useRef<{
    filters: { showNonEpicIssues: boolean; showSelfContainedIssues: boolean };
    pipelineHidden: Record<string, boolean>;
  }>();
  filterSettingsRef.current = {
    filters: { showNonEpicIssues, showSelfContainedIssues },
    pipelineHidden,
  };

  // The data as fetched, before filtering.
  const fetchedRef = useRef<{
    key: string;
    graphData: GraphData;
    baseline: GraphData;
  } | null>(null);
  // The graph being fetched, and the unapplied edits to make again on it. Kept
  // until the fetch finishes, so a fetch that replaces it (e.g. for a quick
  // second settings change) still has the edits, which the graph no longer
  // has a baseline to work out from.
  const fetchingRef = useRef<{
    key: string;
    pendingEdges: PendingEdges | null;
  } | null>(null);

  const toast = useToast();

  const showGraph = useCallback(
    (
      fetchedGraphData: GraphData,
      graphKey: string,
      pendingEdges: PendingEdges | null = null,
    ) => {
      // Always set during render, before effects run.
      const { filters, pipelineHidden } = filterSettingsRef.current!;
      const filtered = filterGraphData(
        fetchedGraphData,
        filters,
        pipelineHidden,
        pendingEdges,
      );

      const dropped = filtered.droppedEdits;
      if (dropped.length) {
        const count = dropped.length;
        toast({
          title: `Discarded ${count} unapplied dependency change${count === 1 ? "" : "s"}`,
          description: <DroppedEditsDescription dropped={dropped} />,
          status: "warning",
          duration: 8000,
          isClosable: true,
        });
      }

      if (filtered.nonEpicIssues) {
        setNonEpicIssues(filtered.nonEpicIssues);
      }
      if (filtered.selfContainedIssues) {
        setSelfContainedIssues(filtered.selfContainedIssues);
      }
      setHiddenIssues(filtered.hiddenIssues);
      setBaselineGraphData(filtered.baseline);
      setCurrentGraphData(filtered.current);

      fetchedRef.current = {
        key: graphKey,
        graphData: fetchedGraphData,
        baseline: filtered.baseline,
      };
    },
    [
      toast,
      setNonEpicIssues,
      setSelfContainedIssues,
      setHiddenIssues,
      setBaselineGraphData,
      setCurrentGraphData,
    ],
  );

  useEffect(() => {
    // Reloading the same graph, e.g. for a settings change, keeps unapplied
    // dependency edits. They don't carry over to a different graph.
    const graphKey = JSON.stringify([workspace, epic, sprint]);
    let pendingEdges: PendingEdges | null = null;
    if (fetchedRef.current?.key === graphKey) {
      pendingEdges = getPendingEdges();
    } else if (fetchingRef.current?.key === graphKey) {
      pendingEdges = fetchingRef.current.pendingEdges;
    }

    fetchedRef.current = null;
    fetchingRef.current = null;

    if (isEmpty(APIKey) || isEmpty(workspace) || epic === "") {
      setLoading(false);
      return;
    }

    fetchingRef.current = { key: graphKey, pendingEdges };

    setLoading(true);
    // Reset baseline while loading a new graph so pending changes don't leak between epics/workspaces.
    setBaselineGraphData(undefined);

    const controller = new AbortController();
    const { signal } = controller;

    getGraphData(workspace, sprint, epic, { showNonEpicBlockedIssues }, signal)
      .then((result) => {
        if (!result) {
          throw new Error("No graph data");
        }
        const { graphData } = result;

        if (signal.aborted) {
          return;
        }
        fetchingRef.current = null;
        // The searched-for issue may not be in the new graph.
        setFocusedIssueId(null);
        setGraphEpic(epic);
        showGraph(graphData, graphKey, pendingEdges);
      })
      .catch((err) => {
        console.log("getGraphData error", err);
        // Aborted for another fetch, which takes over the pending edits.
        if (signal.aborted) {
          return;
        }
        fetchingRef.current = null;
        setGraphEpic(epic);
        setCurrentGraphData([]);
      })
      .finally(() => {
        // Otherwise the fetch that replaced this one is still loading.
        if (!signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort("getGraphData");
  }, [
    workspace,
    epic,
    APIKey,
    sprint,
    showNonEpicBlockedIssues,
    fetchCount,
    showGraph,
    setBaselineGraphData,
    setCurrentGraphData,
    setFocusedIssueId,
  ]);

  // Filter changes re-filter the fetched data, without fetching it again.
  // Before the browser paints, so the unfiltered graph never shows.
  const isFirstFilterRun = useRef(true);
  useLayoutEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }

    const fetched = fetchedRef.current;

    // Nothing fetched yet, or a fetch is under way and will use the new filters.
    if (!fetched) {
      return;
    }

    // Once changes have been applied to Zenhub, the fetched data is out of
    // date, so fetch it again.
    if (store.get(baselineGraphDataAtom) !== fetched.baseline) {
      setFetchCount((count) => count + 1);
      return;
    }

    showGraph(fetched.graphData, fetched.key, getPendingEdges());
  }, [showNonEpicIssues, showSelfContainedIssues, pipelineHidden, showGraph]);

  // The graph stays on screen while it reloads, so the view doesn't jump or
  // flash, but it's dimmed and can't be edited until the new data is in.
  return (
    <Box h="var(--main-height)" position="relative">
      <Box
        h="100%"
        opacity={loading ? 0.4 : 1}
        pointerEvents={loading ? "none" : undefined}
        transition="opacity 0.2s"
        aria-busy={loading}
      >
        <Graph epic={graphEpic} loading={loading} />
      </Box>
      {loading && <LoadingIndicator />}
      <IssuePreviewPopup />
      <SelectionCountPill />
    </Box>
  );
}
