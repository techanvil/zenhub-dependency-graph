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
import { computePendingDependencyOps } from "../../data/dependency-changes";
import {
  filterGraphData,
  type DroppedEdit,
  type PendingEdges,
} from "../../data/filter-graph-data";
import { formatIssueReference, isEmpty } from "../../utils/common";
import {
  APIKeyAtom,
  appSettingsAtom,
  baselineGraphDataAtom,
  containerAtom,
  currentGraphDataAtom,
  focusedIssueIdAtom,
  graphStatusesAtom,
  hiddenIssuesAtom,
  externalIssuesAtom,
  hiddenStatusesAtom,
  iterationAtom,
  providerIdAtom,
  rootAtom,
  rootKeyAtom,
  selfContainedIssuesAtom,
  store,
} from "../../store/atoms";
import { useProvider } from "../../providers";
import IssuePreviewPopup from "../IssuePreviewPopup/IssuePreviewPopup";
import SelectionCountPill from "../SelectionCountPill/SelectionCountPill";
import type { GraphData, GraphNodeData } from "../../graph/types";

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
 * to the service yet, as the edges they create and delete.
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
  graphData,
}: {
  dropped: readonly DroppedEdit[];
  /** The graph the edits were made on, to name their issues from. */
  graphData: GraphData;
}) {
  const displayIds = new Map(
    graphData.map(({ id, displayId }) => [id, displayId]),
  );
  const name = (id: string) => formatIssueReference(displayIds.get(id) ?? id);

  return (
    <>
      <Box as="ul" pl="4">
        {dropped.map(({ kind, sourceId, targetId, reason }) => (
          <li key={`${kind}:${sourceId}->${targetId}`}>
            {kind === "create" ? "Adding" : "Removing"} {name(sourceId)} blocks{" "}
            {name(targetId)}:{" "}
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

/** The statuses of the graph's issues, in the order they first come. */
function getStatuses(graphData: readonly GraphNodeData[]) {
  return [...new Set(graphData.map(({ status }) => status))];
}

export default function SVG() {
  const [loading, setLoading] = useState(false);
  // Bumped to fetch the graph again.
  const [fetchCount, setFetchCount] = useState(0);
  // Whose graph is on screen (see `rootKeyAtom`), which lags behind the
  // chosen root issue while a new one loads.
  const [graphRootKey, setGraphRootKey] = useState<string | null>(null);

  const setExternalIssues = useSetAtom(externalIssuesAtom);
  const setSelfContainedIssues = useSetAtom(selfContainedIssuesAtom);
  const setHiddenIssues = useSetAtom(hiddenIssuesAtom);
  const setCurrentGraphData = useSetAtom(currentGraphDataAtom);
  const setBaselineGraphData = useSetAtom(baselineGraphDataAtom);
  const setFocusedIssueId = useSetAtom(focusedIssueIdAtom);
  const setGraphStatuses = useSetAtom(graphStatusesAtom);

  const provider = useProvider();
  const APIKey = useAtomValue(APIKeyAtom);
  const appSettings = useAtomValue(appSettingsAtom);
  const providerId = useAtomValue(providerIdAtom);
  const container = useAtomValue(containerAtom);
  const root = useAtomValue(rootAtom);
  const iteration = useAtomValue(iterationAtom);
  const rootKey = useAtomValue(rootKeyAtom);
  // Says which graph is chosen, to tell fetched data for it apart.
  const graphKey = JSON.stringify([providerId, container, root, iteration]);
  const hiddenStatuses = useAtomValue(hiddenStatusesAtom);

  // Settings fall into three groups. This one changes what's fetched...
  const { showNonEpicBlockedIssues } = appSettings;
  // ...these filter what was fetched, so changing them doesn't need a fetch...
  const { showNonEpicIssues, showSelfContainedIssues } = appSettings;
  // ...and the rest only change how the graph is drawn, which `Graph` handles,
  // including whether ancestor dependencies are shown.

  const filterSettingsRef = useRef<{
    filters: { showNonEpicIssues: boolean; showSelfContainedIssues: boolean };
    hiddenStatuses: Record<string, boolean>;
  }>();
  filterSettingsRef.current = {
    filters: { showNonEpicIssues, showSelfContainedIssues },
    hiddenStatuses,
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
      const { filters, hiddenStatuses } = filterSettingsRef.current!;
      const filtered = filterGraphData(
        fetchedGraphData,
        filters,
        hiddenStatuses,
        pendingEdges,
      );

      const dropped = filtered.droppedEdits;
      if (dropped.length) {
        const count = dropped.length;
        toast({
          title: `Discarded ${count} unapplied dependency change${count === 1 ? "" : "s"}`,
          description: (
            <DroppedEditsDescription
              dropped={dropped}
              graphData={fetchedGraphData}
            />
          ),
          status: "warning",
          duration: 8000,
          isClosable: true,
        });
      }

      if (filtered.externalIssues) {
        setExternalIssues(filtered.externalIssues);
      }
      if (filtered.selfContainedIssues) {
        setSelfContainedIssues(filtered.selfContainedIssues);
      }
      setHiddenIssues(filtered.hiddenIssues);
      setGraphStatuses(getStatuses(fetchedGraphData));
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
      setExternalIssues,
      setSelfContainedIssues,
      setHiddenIssues,
      setGraphStatuses,
      setBaselineGraphData,
      setCurrentGraphData,
    ],
  );

  useEffect(() => {
    // Reloading the same graph, e.g. for a settings change, keeps unapplied
    // dependency edits. They don't carry over to a different graph.
    let pendingEdges: PendingEdges | null = null;
    if (fetchedRef.current?.key === graphKey) {
      pendingEdges = getPendingEdges();
    } else if (fetchingRef.current?.key === graphKey) {
      pendingEdges = fetchingRef.current.pendingEdges;
    }

    fetchedRef.current = null;
    fetchingRef.current = null;

    // With no graph chosen (e.g. after switching provider, which clears what
    // was chosen), take the previous one off the page.
    if (isEmpty(APIKey) || isEmpty(container) || isEmpty(root)) {
      setLoading(false);
      setFocusedIssueId(null);
      setGraphRootKey(rootKey);
      setGraphStatuses([]);
      setExternalIssues(undefined);
      setSelfContainedIssues(undefined);
      setHiddenIssues(undefined);
      setBaselineGraphData(undefined);
      setCurrentGraphData(undefined);
      return;
    }

    fetchingRef.current = { key: graphKey, pendingEdges };

    setLoading(true);
    // Reset baseline while loading a new graph so pending changes don't leak between graphs.
    setBaselineGraphData(undefined);

    const controller = new AbortController();
    const { signal } = controller;

    provider
      .getGraphData(
        { container, root, iteration },
        { includeBlockedExternalIssues: showNonEpicBlockedIssues },
        signal,
      )
      .then((graphData) => {
        if (signal.aborted) {
          return;
        }
        fetchingRef.current = null;
        // The searched-for issue may not be in the new graph.
        setFocusedIssueId(null);
        setGraphRootKey(rootKey);
        showGraph(graphData, graphKey, pendingEdges);
      })
      .catch((err) => {
        console.log("getGraphData error", err);
        // Aborted for another fetch, which takes over the pending edits.
        if (signal.aborted) {
          return;
        }
        fetchingRef.current = null;
        setGraphRootKey(rootKey);
        setGraphStatuses([]);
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
    provider,
    providerId,
    container,
    root,
    rootKey,
    APIKey,
    iteration,
    showNonEpicBlockedIssues,
    fetchCount,
    showGraph,
    setBaselineGraphData,
    setCurrentGraphData,
    setFocusedIssueId,
    setGraphStatuses,
    setExternalIssues,
    setSelfContainedIssues,
    setHiddenIssues,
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
    // Or the fetched data is for another graph: a different container can
    // have different hidden statuses, and this runs before the effect that
    // fetches the chosen graph, which will use them.
    if (!fetched || fetched.key !== graphKey) {
      return;
    }

    // Once changes have been applied to the service, the fetched data is out of
    // date, so fetch it again.
    if (store.get(baselineGraphDataAtom) !== fetched.baseline) {
      setFetchCount((count) => count + 1);
      return;
    }

    showGraph(fetched.graphData, fetched.key, getPendingEdges());
  }, [
    showNonEpicIssues,
    showSelfContainedIssues,
    hiddenStatuses,
    showGraph,
    graphKey,
  ]);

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
        <Graph rootKey={graphRootKey} loading={loading} />
      </Box>
      {loading && <LoadingIndicator />}
      <IssuePreviewPopup />
      <SelectionCountPill />
    </Box>
  );
}
