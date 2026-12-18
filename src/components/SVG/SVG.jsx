/**
 * External dependencies
 */
import { useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { Box, Text } from "@chakra-ui/react";

/**
 * Internal dependencies
 */
import {
  removeAncestors,
  removeNonEpicIssues,
  removeSelfContainedIssues,
  removePipelineIssues,
} from "../../graph/filters";
import Graph from "../../graph/Graph";
import { getGraphData } from "../../data/graph-data";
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
  workspaceAtom,
} from "../../store/atoms";
import IssuePreviewPopup from "../IssuePreviewPopup/IssuePreviewPopup";
import SelectionCountPill from "../SelectionCountPill/SelectionCountPill";
import { cloneGraphData } from "../../utils/clone-graph-data";

export default function SVG() {
  const [loading, setLoading] = useState(false);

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

  useEffect(() => {
    if (isEmpty(APIKey) || isEmpty(workspace) || isEmpty(epic)) {
      return;
    }

    setLoading(true);
    // Reset baseline while loading a new graph so pending changes don't leak between epics/workspaces.
    setBaselineGraphData(undefined);

    const controller = new AbortController();
    const { signal } = controller;

    getGraphData(workspace, sprint, epic, appSettings, signal)
      .then(({ graphData }) => {
        if (!appSettings.showNonEpicIssues) {
          const nonEpicIssues = removeNonEpicIssues(graphData);
          setNonEpicIssues(nonEpicIssues);
        }

        if (!appSettings.showSelfContainedIssues) {
          const selfContainedIssues = removeSelfContainedIssues(graphData);
          setSelfContainedIssues(selfContainedIssues);
        }

        const hiddenIssues = [];
        Object.keys(pipelineHidden).forEach((pipelineName) => {
          hiddenIssues.push(...removePipelineIssues(graphData, pipelineName));
        });
        setHiddenIssues(hiddenIssues);

        // The baseline keeps ancestor dependencies, so that applying changes
        // doesn't delete them from Zenhub. The pending changes are worked out
        // against a copy with them removed.
        setBaselineGraphData(cloneGraphData(graphData));

        const current = cloneGraphData(graphData);
        if (!appSettings.showAncestorDependencies) {
          removeAncestors(current);
        }

        // The searched-for issue may not be in the new graph.
        setFocusedIssueId(null);
        setCurrentGraphData(current);
      })
      .catch((err) => {
        console.log("getGraphData error", err);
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
    appSettings,
    setNonEpicIssues,
    setSelfContainedIssues,
    setHiddenIssues,
    setCurrentGraphData,
    setBaselineGraphData,
    setFocusedIssueId,
    sprint,
    pipelineHidden,
  ]);

  if (loading) {
    return <Text padding="20px">⏳ Loading...</Text>;
  }

  return (
    <Box h="var(--main-height)" position="relative">
      <Graph />
      <IssuePreviewPopup />
      <SelectionCountPill />
    </Box>
  );
}
