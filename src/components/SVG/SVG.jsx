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
import {
  removeNonEpicIssues,
  removeSelfContainedIssues,
  removePipelineIssues,
} from "../../graph/filters";
import Graph from "../../graph/Graph";
import { getGraphData } from "../../data/graph-data";
import { computePendingDependencyOps } from "../../data/dependency-changes";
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
import { cloneGraphData } from "../../utils/clone-graph-data";

/**
 * Applies the display filters to freshly fetched graph data, which it leaves
 * untouched, returning the graph to show and the issues the filters removed.
 */
function filterGraphData(
  fetchedGraphData,
  { showNonEpicIssues, showSelfContainedIssues },
  pipelineHidden,
  pendingEdges,
) {
  const graphData = cloneGraphData(fetchedGraphData);
  const filtered = {};

  if (!showNonEpicIssues) {
    filtered.nonEpicIssues = removeNonEpicIssues(graphData);
  }

  if (!showSelfContainedIssues) {
    filtered.selfContainedIssues = removeSelfContainedIssues(graphData);
  }

  filtered.hiddenIssues = [];
  Object.keys(pipelineHidden).forEach((pipelineName) => {
    filtered.hiddenIssues.push(
      ...removePipelineIssues(graphData, pipelineName),
    );
  });

  // Both keep every dependency: hiding ancestor dependencies is only done for
  // display (see `displayedGraphDataAtom`), so pending changes are only edits.
  filtered.baseline = cloneGraphData(graphData);

  filtered.current = cloneGraphData(graphData);
  filtered.droppedEditCount = pendingEdges
    ? replayPendingEdges(filtered.current, pendingEdges)
    : 0;

  return filtered;
}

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
function getPendingEdges() {
  const baseline = store.get(baselineGraphDataAtom);
  const current = store.get(currentGraphDataAtom);

  if (!baseline || !current) {
    return null;
  }

  const { creates, deletes } = computePendingDependencyOps(baseline, current);

  return creates.length || deletes.length ? { creates, deletes } : null;
}

/**
 * Makes unapplied edits again on a newly filtered graph. Returns how many
 * couldn't be, because they involve issues it no longer shows.
 */
function replayPendingEdges(graphData, { creates, deletes }) {
  const nodesById = new Map(graphData.map((node) => [node.id, node]));
  let dropped = 0;

  creates.forEach(({ sourceId, targetId }) => {
    const target = nodesById.get(targetId);

    if (!target || !nodesById.has(sourceId)) {
      dropped++;
      return;
    }

    if (!target.parentIds.includes(sourceId)) {
      target.parentIds = [...target.parentIds, sourceId];
    }
  });

  deletes.forEach(({ sourceId, targetId }) => {
    const target = nodesById.get(targetId);

    if (!target || !nodesById.has(sourceId)) {
      dropped++;
      return;
    }

    target.parentIds = target.parentIds.filter((id) => id !== sourceId);
  });

  return dropped;
}

export default function SVG() {
  const [loading, setLoading] = useState(false);
  // Bumped to fetch the graph again.
  const [fetchCount, setFetchCount] = useState(0);
  // The epic of the graph on screen, which lags behind the selected epic while
  // a new one loads.
  const [graphEpic, setGraphEpic] = useState(null);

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

  const filterSettingsRef = useRef();
  filterSettingsRef.current = {
    filters: { showNonEpicIssues, showSelfContainedIssues },
    pipelineHidden,
  };

  // The data as fetched, before filtering.
  const fetchedRef = useRef(null);

  const toast = useToast();

  const showGraph = useCallback(
    (fetchedGraphData, graphKey, pendingEdges = null) => {
      const { filters, pipelineHidden } = filterSettingsRef.current;
      const filtered = filterGraphData(
        fetchedGraphData,
        filters,
        pipelineHidden,
        pendingEdges,
      );

      if (filtered.droppedEditCount) {
        const count = filtered.droppedEditCount;
        toast({
          title: `Discarded ${count} unapplied dependency change${count === 1 ? "" : "s"}`,
          description:
            "They involved issues that are now hidden from the graph.",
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
    const previous = fetchedRef.current;
    const pendingEdges = previous?.key === graphKey ? getPendingEdges() : null;

    fetchedRef.current = null;

    if (isEmpty(APIKey) || isEmpty(workspace) || isEmpty(epic)) {
      return;
    }

    setLoading(true);
    // Reset baseline while loading a new graph so pending changes don't leak between epics/workspaces.
    setBaselineGraphData(undefined);

    const controller = new AbortController();
    const { signal } = controller;

    getGraphData(workspace, sprint, epic, { showNonEpicBlockedIssues }, signal)
      .then(({ graphData }) => {
        // The searched-for issue may not be in the new graph.
        setFocusedIssueId(null);
        setGraphEpic(epic);
        showGraph(graphData, graphKey, pendingEdges);
      })
      .catch((err) => {
        console.log("getGraphData error", err);
        setGraphEpic(epic);
        setCurrentGraphData([]);
      })
      .finally(() => {
        setLoading(false);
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
        <Graph epic={graphEpic} />
      </Box>
      {loading && <LoadingIndicator />}
      <IssuePreviewPopup />
      <SelectionCountPill />
    </Box>
  );
}
