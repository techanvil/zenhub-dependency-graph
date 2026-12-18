import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { Box } from "@chakra-ui/react";

import {
  additionalColorsAtom,
  appSettingsAtom,
  closedIssuePreviewPopup,
  coordinateOverridesAtom,
  currentGraphDataAtom,
  epicAtom,
  focusedIssueIdAtom,
  issuePreviewPopupAtom,
  pipelineColorsAtom,
  store,
} from "../store/atoms";
import {
  getArrowEndColor,
  getEdgeGeometry,
  getNodeColor,
  getNodeTextColor,
} from "./geometry";
import { computeLayout, type GraphLayout } from "./layout";
import { EdgeArrow, EdgeGradient, EdgeLine, getEdgeKey } from "./GraphEdge";
import { GraphNode } from "./GraphNode";
import { ZoomControls } from "./ZoomControls";
import { useZoom } from "./hooks/useZoom";
import { useCtrlKey } from "./hooks/useModifierKeys";
import type {
  AppSettings,
  CoordinateOverrides,
  GraphNodeData,
  PipelineColors,
} from "./types";

// Grace period before hiding a node's info icon once the pointer leaves it, so
// that briefly straying off the node on the way to the icon doesn't hide it.
const INFO_ICON_HIDE_DELAY = 300;
const FADED_OPACITY = 0.3;

const emptyGraphData: GraphNodeData[] = [];

/** The ids of the issue and the issues it blocks or is blocked by. */
function getRelatedIds(layout: GraphLayout, id: string) {
  const related = new Set([id]);

  layout.links.forEach(({ sourceId, targetId }) => {
    if (sourceId === id) related.add(targetId);
    if (targetId === id) related.add(sourceId);
  });

  return related;
}

export default function Graph() {
  const graphData =
    (useAtomValue(currentGraphDataAtom) as GraphNodeData[] | undefined) ??
    emptyGraphData;
  const appSettings = useAtomValue(appSettingsAtom) as AppSettings;
  const pipelineColors = useAtomValue(pipelineColorsAtom) as PipelineColors;
  const additionalColors = useAtomValue(additionalColorsAtom) as Record<
    string,
    string
  >;
  const epic = useAtomValue(epicAtom);
  const coordinateOverrides = useAtomValue(
    coordinateOverridesAtom,
  ) as CoordinateOverrides;
  const focusedIssueId = useAtomValue(focusedIssueIdAtom) as string | null;
  const popupState = useAtomValue(issuePreviewPopupAtom);

  const {
    highlightRelatedIssues,
    showGrid,
    showIssueDetails,
    showIssueEstimates,
    showIssueSprints,
    showIssuePreviews,
    snapToGrid,
  } = appSettings;

  const layout = useMemo(
    () =>
      computeLayout(
        graphData,
        { snapToGrid, showIssueDetails, showIssueSprints },
        coordinateOverrides || {},
      ),
    [
      graphData,
      snapToGrid,
      showIssueDetails,
      showIssueSprints,
      coordinateOverrides,
    ],
  );

  const { dims, colorMap } = layout;

  const zoom = useZoom<SVGSVGElement>({
    contentWidth: layout.width,
    contentHeight: layout.height,
    resetKey: epic,
  });

  const ctrlDown = useCtrlKey();

  // Kept in refs for event handlers, so the handlers can stay stable and the
  // memoised nodes don't re-render.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const transformRef = useRef(zoom.transform);
  transformRef.current = zoom.transform;

  // --- Hover and info icons ---

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [infoIconId, setInfoIconId] = useState<string | null>(null);
  const infoIconHideTimeout = useRef<ReturnType<typeof setTimeout>>();

  const clearInfoIconHide = useCallback(() => {
    clearTimeout(infoIconHideTimeout.current);
    infoIconHideTimeout.current = undefined;
  }, []);

  useEffect(() => clearInfoIconHide, [clearInfoIconHide]);

  const onNodePointerEnter = useCallback(
    (id: string) => {
      clearInfoIconHide();
      setHoveredId(id);
      setInfoIconId(id);
    },
    [clearInfoIconHide],
  );

  const onNodePointerLeave = useCallback(
    (id: string) => {
      setHoveredId((current) => (current === id ? null : current));

      clearInfoIconHide();
      infoIconHideTimeout.current = setTimeout(() => {
        infoIconHideTimeout.current = undefined;

        // Keep the icon if its issue's popup was opened during the grace period.
        const popup = store.get(issuePreviewPopupAtom);
        const isPopupOpenForThisIssue =
          (popup.isOpen || popup.isMeasuring) && popup.issueData?.id === id;

        if (!isPopupOpenForThisIssue) {
          setInfoIconId((current) => (current === id ? null : current));
        }
      }, INFO_ICON_HIDE_DELAY);
    },
    [clearInfoIconHide],
  );

  // Closing the popup hides the info icons.
  const isPopupShown = popupState.isOpen || popupState.isMeasuring;
  useEffect(() => {
    if (!isPopupShown) {
      setInfoIconId(null);
    }
  }, [isPopupShown]);

  const onInfoIconClick = useCallback((id: string) => {
    const popup = store.get(issuePreviewPopupAtom);

    if (popup.isOpen && popup.issueData?.id === id) {
      store.set(issuePreviewPopupAtom, closedIssuePreviewPopup);
      return;
    }

    const node = layoutRef.current.nodesById.get(id);
    const svg = zoom.svgRef.current;
    if (!node || !svg) return;

    const { data } = node;
    const svgRect = svg.getBoundingClientRect();
    const [x, y] = transformRef.current.apply([node.x, node.y]);

    setInfoIconId(id);
    store.set(issuePreviewPopupAtom, {
      isOpen: false,
      isMeasuring: true,
      issueData: {
        id: data.id,
        title: data.title,
        body: data.body || "",
        htmlUrl: data.htmlUrl,
        assignees: data.assignees || [],
        estimate: data.estimate == null ? undefined : String(data.estimate),
        pipelineName: data.pipelineName,
      },
      position: { x: -9999, y: -9999 },
      anchor: { x: svgRect.left + x, y: svgRect.top + y },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Search ---

  const { centreOn } = zoom;
  useEffect(() => {
    if (!focusedIssueId) return;

    const node = layoutRef.current.nodesById.get(String(focusedIssueId));
    if (node) {
      centreOn(node.x, node.y);
    }
  }, [focusedIssueId, centreOn]);

  // --- Rendering ---

  const relatedIds = useMemo(
    () =>
      highlightRelatedIssues && hoveredId
        ? getRelatedIds(layout, hoveredId)
        : null,
    [highlightRelatedIssues, hoveredId, layout],
  );

  const edges = useMemo(
    () =>
      layout.links.map((link) => {
        const source = layout.nodesById.get(link.sourceId)!;
        const target = layout.nodesById.get(link.targetId)!;

        return {
          ...link,
          key: getEdgeKey(link.sourceId, link.targetId),
          geometry: getEdgeGeometry(link.points, dims),
          startColor: getNodeColor(source.data, pipelineColors, colorMap),
          endColor: getArrowEndColor(
            source.data,
            target.data,
            pipelineColors,
            colorMap,
          ),
        };
      }),
    [layout, dims, pipelineColors, colorMap],
  );

  const edgeOpacity = (sourceId: string, targetId: string) =>
    relatedIds && hoveredId !== sourceId && hoveredId !== targetId
      ? FADED_OPACITY
      : 1;

  const gridPatternId = "smallGrid";

  return (
    <Box position="relative" w="100%" h="100%">
      <svg
        id="zdg-graph"
        ref={zoom.svgRef}
        style={{ width: "100%", height: "100%", display: "block" }}
      >
        <defs>
          {showGrid && (
            <pattern
              id={gridPatternId}
              width={dims.gridWidth}
              height={dims.gridHeight}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={`M ${dims.gridWidth} 0 L 0 0 0 ${dims.gridHeight}`}
                fill="none"
                strokeWidth={0.5}
                style={{ stroke: "var(--zdg-grid-stroke)" }}
              />
            </pattern>
          )}
          {edges.map(
            ({ key, sourceId, targetId, geometry, startColor, endColor }) => (
              <EdgeGradient
                key={key}
                sourceId={sourceId}
                targetId={targetId}
                geometry={geometry}
                startColor={startColor}
                endColor={endColor}
              />
            ),
          )}
        </defs>

        <g className="zdg-viewport" transform={zoom.transform.toString()}>
          <rect
            className="zdg-background"
            width={layout.width}
            height={layout.height}
            fill={showGrid ? `url(#${gridPatternId})` : undefined}
            style={showGrid ? undefined : { fill: "var(--zdg-bg-transparent)" }}
          />

          <g className="zdg-edges">
            {edges.map(({ key, sourceId, targetId, geometry }) => (
              <EdgeLine
                key={key}
                sourceId={sourceId}
                targetId={targetId}
                geometry={geometry}
                opacity={edgeOpacity(sourceId, targetId)}
              />
            ))}
          </g>

          <g className="zdg-nodes">
            {layout.nodes.map(({ id, x, y, data }) => {
              const overlapOpacity = layout.overlapOpacities[id] || 1;

              return (
                <GraphNode
                  key={id}
                  data={data}
                  x={x}
                  y={y}
                  rectWidth={dims.rectWidth}
                  rectHeight={dims.rectHeight}
                  fill={getNodeColor(data, pipelineColors, colorMap)}
                  textColor={getNodeTextColor(data, pipelineColors, colorMap)}
                  sprintOutlineColor={additionalColors["Selected sprint"]}
                  opacity={
                    relatedIds && !relatedIds.has(id)
                      ? FADED_OPACITY
                      : overlapOpacity
                  }
                  showIssueDetails={!!showIssueDetails}
                  showIssueEstimates={!!showIssueEstimates}
                  showIssueSprints={!!showIssueSprints}
                  showInfoIcon={!!showIssuePreviews}
                  infoIconVisible={
                    infoIconId === id && !(ctrlDown && hoveredId === id)
                  }
                  isSelected={false}
                  isDragging={false}
                  isSearchMatch={
                    focusedIssueId != null && String(focusedIssueId) === id
                  }
                  isDropTarget={false}
                  showDependencyHandle={false}
                  onPointerEnter={onNodePointerEnter}
                  onPointerLeave={onNodePointerLeave}
                  onInfoIconClick={onInfoIconClick}
                />
              );
            })}
          </g>

          <g className="zdg-graph-arrows">
            {edges.map(({ key, sourceId, targetId, geometry, endColor }) => (
              <EdgeArrow
                key={key}
                geometry={geometry}
                color={endColor}
                arrowSize={dims.arrowSize}
                opacity={edgeOpacity(sourceId, targetId)}
              />
            ))}
          </g>
        </g>
      </svg>

      <ZoomControls
        onZoomIn={zoom.zoomIn}
        onZoomOut={zoom.zoomOut}
        onFit={zoom.fit}
      />
    </Box>
  );
}
