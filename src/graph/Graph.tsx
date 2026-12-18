import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { Box, Text } from "@chakra-ui/react";

import {
  additionalColorsAtom,
  appSettingsAtom,
  closedIssuePreviewPopup,
  coordinateOverridesAtom,
  currentGraphDataAtom,
  focusedIssueIdAtom,
  rootKeyAtom,
  issuePreviewPopupAtom,
  providerMetaAtom,
  selectedIssueCountAtom,
  store,
} from "../store/atoms";
import { displayedGraphDataAtom } from "../store/displayed-graph";
import { statusColorsAtom } from "../store/status-colors";
import { CHOSEN_ITERATION_COLOR_KEY } from "./constants";
import {
  getArrowEndColor,
  getEdgeGeometry,
  getNodeColor,
  getNodeTextColor,
  toFixedDecimalPlaces,
  type EdgeGeometry,
} from "./geometry";
import {
  applyDragOffset,
  computeLayout,
  snapPoint,
  type GraphLayout,
  type LayoutLink,
} from "./layout";
import { EdgeArrow, EdgeGradient, EdgeLine, getEdgeKey } from "./GraphEdge";
import { GraphNode } from "./GraphNode";
import { ZoomControls } from "./ZoomControls";
import { useZoom } from "./hooks/useZoom";
import { useCtrlKey } from "./hooks/useModifierKeys";
import { getSelectionRect, useLasso, type Rect } from "./hooks/useLasso";
import { useNodeDrag, type NodeDrag } from "./hooks/useNodeDrag";
import { useDependencyEdit } from "./hooks/useDependencyEdit";
import { EditOverlay, EditUnderlay } from "./DependencyEditLayers";
import { ExitingGraph, type GraphFrame } from "./ExitingGraph";
import {
  getTimingStyle,
  planEnter,
  planExit,
  type GraphTransitionPlan,
} from "./transition";
import type { CoordinateOverrides, GraphData, GraphNodeData } from "./types";

// Grace period before hiding a node's info icon once the pointer leaves it, so
// that briefly straying off the node on the way to the icon doesn't hide it.
const INFO_ICON_HIDE_DELAY = 300;
const FADED_OPACITY = 0.3;

const emptyGraphData: GraphData = [];

interface GraphTransition {
  exit: { frame: GraphFrame; plan: GraphTransitionPlan } | null;
  enter: GraphTransitionPlan;
}

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The animation from the last graph shown to the new one: the old one unwinds,
 * then the new one builds. With reduced motion, the new one just fades in.
 */
function createTransition(
  lastFrame: GraphFrame | null,
  layout: GraphLayout,
): GraphTransition {
  const reduced = prefersReducedMotion();
  const exitFrame =
    !reduced && lastFrame?.layout.nodes.length ? lastFrame : null;

  const exit = exitFrame && {
    frame: exitFrame,
    plan: planExit(
      exitFrame.layout.nodes.map(({ id }) => id),
      exitFrame.layout.links,
    ),
  };

  const nodeIds = layout.nodes.map(({ id }) => id);
  const enter = reduced
    ? planEnter(nodeIds, [], 0)
    : planEnter(nodeIds, layout.links, exit?.plan.endMs ?? 0);

  return { exit, enter };
}
const emptyPositions: CoordinateOverrides = {};

/** The ids of the issue and the issues it blocks or is blocked by. */
function getRelatedIds(layout: GraphLayout, id: string) {
  const related = new Set([id]);

  layout.links.forEach(({ sourceId, targetId }) => {
    if (sourceId === id) related.add(targetId);
    if (targetId === id) related.add(sourceId);
  });

  return related;
}

// Edge geometry only changes when an edge's points do, so it's cached per
// link. Dragging recreates only the links touching the dragged nodes.
const edgeGeometryCache = new WeakMap<LayoutLink, EdgeGeometry>();

function getCachedEdgeGeometry(link: LayoutLink, layout: GraphLayout) {
  let geometry = edgeGeometryCache.get(link);

  if (!geometry) {
    geometry = getEdgeGeometry(link.points, layout.dims);
    edgeGeometryCache.set(link, geometry);
  }

  return geometry;
}

const outlineProps = {
  rx: 5,
  ry: 5,
  x: 0,
  y: 0,
  stroke: "#2378ae",
  strokeDasharray: "6,3",
  strokeLinecap: "butt" as const,
  strokeWidth: 1,
  fill: "rgba(0,0,0,0)",
};

/** A dashed outline, positioned by transform so the CSS transition applies. */
function Outline({ className, rect }: { className: string; rect: Rect }) {
  return (
    <rect
      className={className}
      {...outlineProps}
      width={rect.width}
      height={rect.height}
      transform={`translate(${rect.x}, ${rect.y})`}
    />
  );
}

/**
 * While a single node is dragged with snap to grid on, where it will land.
 */
function getDropTargetRect(
  layout: GraphLayout,
  drag: NodeDrag | null,
  snapToGrid: boolean,
): Rect | null {
  if (!drag || !snapToGrid || drag.isSelectionDrag) {
    return null;
  }

  const node = layout.nodesById.get(drag.anchorId);
  if (!node) return null;

  const target = snapPoint(
    {
      x: toFixedDecimalPlaces(node.x + drag.dx, 1),
      y: toFixedDecimalPlaces(node.y + drag.dy, 1),
    },
    layout.dims,
    true,
  );

  // Leave room for an iteration outline on an issue already there.
  const targetHasOutline = layout.nodes.some(
    ({ id, x, y, data }) =>
      id !== node.id &&
      x === target.x &&
      y === target.y &&
      data.isInChosenIteration,
  );
  const padding = targetHasOutline ? 10 : 5;
  const width = layout.dims.rectWidth + padding;
  const height = layout.dims.rectHeight + padding;

  return {
    x: target.x - width / 2,
    y: target.y - height / 2,
    width,
    height,
  };
}

/**
 * The box around the selection. While the selection is dragged with snap to
 * grid on, it moves in grid steps to show where the nodes will land.
 */
function getSelectionOutline(
  layout: GraphLayout,
  selectedIds: ReadonlySet<string>,
  drag: NodeDrag | null,
  snapToGrid: boolean,
): Rect | null {
  if (!selectedIds.size) {
    return null;
  }

  let offset = { x: 0, y: 0 };

  if (drag?.isSelectionDrag) {
    offset = { x: drag.dx, y: drag.dy };

    const anchor = layout.nodesById.get(drag.anchorId);
    if (snapToGrid && anchor) {
      const snapped = snapPoint(
        {
          x: toFixedDecimalPlaces(anchor.x + drag.dx, 1),
          y: toFixedDecimalPlaces(anchor.y + drag.dy, 1),
        },
        layout.dims,
        true,
      );
      offset = { x: snapped.x - anchor.x, y: snapped.y - anchor.y };
    }
  }

  return getSelectionRect(layout, selectedIds, offset);
}

type GraphProps = {
  /**
   * Says whose graph the graph data is, e.g. which epic's (see
   * `rootKeyAtom`), or null if none has been loaded.
   */
  rootKey: string | null;
  /** Whether new graph data is being fetched. */
  loading?: boolean;
};

export default function Graph({ rootKey, loading = false }: GraphProps) {
  // Every dependency, which edits are made to...
  const graphData = useAtomValue(currentGraphDataAtom) ?? emptyGraphData;
  // ...and those shown, which are laid out.
  const displayedGraphData =
    useAtomValue(displayedGraphDataAtom) ?? emptyGraphData;
  const appSettings = useAtomValue(appSettingsAtom);
  const statusColors = useAtomValue(statusColorsAtom);
  const { statusAbbreviations } = useAtomValue(providerMetaAtom);
  const additionalColors = useAtomValue(additionalColorsAtom);
  const chosenIterationOutlineColor =
    additionalColors[CHOSEN_ITERATION_COLOR_KEY];
  const selectedRootKey = useAtomValue(rootKeyAtom);
  const selectedGraphOverrides = useAtomValue(coordinateOverridesAtom);
  // Saved positions are per graph (e.g. per epic). While another graph loads,
  // keep using those of the graph on screen, so it doesn't revert to the
  // default layout.
  const graphOverridesRef = useRef(selectedGraphOverrides);
  if (rootKey === selectedRootKey) {
    graphOverridesRef.current = selectedGraphOverrides;
  }
  const coordinateOverrides = graphOverridesRef.current;
  const saveCoordinateOverrides = useSetAtom(coordinateOverridesAtom);
  const setCurrentGraphData = useSetAtom(currentGraphDataAtom);
  const setSelectedIssueCount = useSetAtom(selectedIssueCountAtom);
  const focusedIssueId = useAtomValue(focusedIssueIdAtom);
  const popupState = useAtomValue(issuePreviewPopupAtom);

  const {
    animateGraphChanges,
    highlightRelatedIssues,
    showGrid,
    showIssueDetails,
    showIssueEstimates,
    showIssueSprints,
    showIssuePreviews,
    snapToGrid,
  } = appSettings;

  // Positions taken when a dependency is edited, so that the edit doesn't
  // re-run the layout and move everything. Saved positions take precedence.
  // They only apply to the edited graph: once the graph is reloaded or
  // re-filtered, it's laid out afresh.
  const [pinned, setPinned] = useState<{
    graphData: GraphData;
    positions: CoordinateOverrides;
  } | null>(null);
  const pinnedPositions =
    pinned?.graphData === graphData ? pinned.positions : emptyPositions;

  const { layout, layoutError } = useMemo(() => {
    const settings = { snapToGrid, showIssueDetails, showIssueSprints };

    try {
      return {
        layout: computeLayout(displayedGraphData, settings, {
          ...pinnedPositions,
          ...coordinateOverrides,
        }),
        layoutError: null,
      };
    } catch (error) {
      // E.g. d3-dag rejecting a graph with a cycle or a missing issue.
      console.log("computeLayout error", error);
      return {
        layout: computeLayout([], settings),
        layoutError: error as Error,
      };
    }
  }, [
    displayedGraphData,
    snapToGrid,
    showIssueDetails,
    showIssueSprints,
    pinnedPositions,
    coordinateOverrides,
  ]);

  const { dims, colorMap } = layout;

  // --- Switching graph ---

  // What was last drawn, to animate away when the graph changes.
  const lastFrameRef = useRef<GraphFrame | null>(null);
  const [transitionRootKey, setTransitionRootKey] = useState(rootKey);
  const [transition, setTransition] = useState<GraphTransition | null>(null);

  if (rootKey !== transitionRootKey) {
    // Set while rendering, so the new graph's first paint is already animated.
    setTransitionRootKey(rootKey);
    setTransition(
      animateGraphChanges
        ? createTransition(lastFrameRef.current, layout)
        : null,
    );
  }

  useEffect(() => {
    if (!transition) return;

    const timeout = setTimeout(
      () => setTransition(null),
      transition.enter.endMs + 50,
    );
    return () => clearTimeout(timeout);
  }, [transition]);

  const zoom = useZoom<SVGSVGElement>({
    contentWidth: layout.width,
    contentHeight: layout.height,
    resetKey: rootKey,
    // Ease to the new graph as the old one unwinds.
    resetDuration: transition?.exit?.plan.endMs ?? 0,
  });

  const ctrlDown = useCtrlKey();

  // Kept in refs for event handlers, so the handlers can stay stable and the
  // memoised nodes don't re-render.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const transformRef = useRef(zoom.transform);
  transformRef.current = zoom.transform;
  const coordinateOverridesRef = useRef(coordinateOverrides);
  coordinateOverridesRef.current = coordinateOverrides;
  const viewportRef = useRef<SVGGElement>(null);

  // --- Selection and dragging ---

  const closePopup = useCallback(() => {
    store.set(issuePreviewPopupAtom, closedIssuePreviewPopup);
  }, []);

  const lasso = useLasso({ viewportRef, layoutRef, onStart: closePopup });
  const { selectedIds } = lasso;
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const onDragEnd = useCallback(
    (positions: CoordinateOverrides) => {
      saveCoordinateOverrides({
        ...coordinateOverridesRef.current,
        ...positions,
      });
    },
    [saveCoordinateOverrides],
  );

  const { drag, isDraggingRef, onNodePointerDown } = useNodeDrag({
    viewportRef,
    layoutRef,
    selectedIdsRef,
    snapToGrid: !!snapToGrid,
    onStart: closePopup,
    onEnd: onDragEnd,
  });

  const displayLayout = useMemo(
    () => applyDragOffset(layout, drag),
    [layout, drag],
  );

  // Drop selected issues which are no longer on the graph.
  const { clearSelection } = lasso;
  useEffect(() => {
    if ([...selectedIds].some((id) => !layout.nodesById.has(id))) {
      clearSelection();
    }
  }, [layout, selectedIds, clearSelection]);

  useEffect(() => {
    setSelectedIssueCount(selectedIds.size);
  }, [selectedIds, setSelectedIssueCount]);

  useEffect(() => () => setSelectedIssueCount(0), [setSelectedIssueCount]);

  // --- Dependency editing ---

  const graphDataRef = useRef(graphData);
  graphDataRef.current = graphData;

  const onDependencyEdit = useCallback(
    (updated: GraphData) => {
      const positions: CoordinateOverrides = {};
      layoutRef.current.nodes.forEach(({ id, x, y }) => {
        positions[id] = { x, y };
      });

      setPinned({ graphData: updated, positions });
      setCurrentGraphData(updated);
    },
    [setCurrentGraphData],
  );

  const edit = useDependencyEdit({
    svgRef: zoom.svgRef,
    viewportRef,
    layoutRef,
    graphDataRef,
    isBusy: () => lasso.isLassoingRef.current || isDraggingRef.current,
    hideAncestorDependencies: !appSettings.showAncestorDependencies,
    onEdit: onDependencyEdit,
  });

  // Letting go of Ctrl leaves edit mode.
  const { hideEdgeUi } = edit;
  useEffect(() => {
    if (!ctrlDown && !edit.drag) {
      hideEdgeUi();
    }
  }, [ctrlDown, edit.drag, hideEdgeUi]);

  // Hover is ignored while lassoing or dragging.
  const { isLassoingRef } = lasso;
  const { isEditDraggingRef } = edit;
  const isInteracting = useCallback(
    () =>
      isLassoingRef.current ||
      isDraggingRef.current ||
      isEditDraggingRef.current,
    [isLassoingRef, isDraggingRef, isEditDraggingRef],
  );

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
      if (isInteracting()) return;

      clearInfoIconHide();
      setHoveredId(id);
      setInfoIconId(id);
    },
    [isInteracting, clearInfoIconHide],
  );

  const onNodePointerLeave = useCallback(
    (id: string) => {
      if (isInteracting()) return;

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
    [isInteracting, clearInfoIconHide],
  );

  // Closing the popup hides the info icons.
  const isPopupShown = popupState.isOpen || popupState.isMeasuring;
  useEffect(() => {
    if (!isPopupShown) {
      setInfoIconId(null);
    }
  }, [isPopupShown]);

  const { svgRef } = zoom;
  const onInfoIconClick = useCallback(
    (id: string) => {
      const popup = store.get(issuePreviewPopupAtom);

      if (popup.isOpen && popup.issueData?.id === id) {
        store.set(issuePreviewPopupAtom, closedIssuePreviewPopup);
        return;
      }

      const node = layoutRef.current.nodesById.get(id);
      const svg = svgRef.current;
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
          displayId: data.displayId,
          title: data.title,
          body: data.body || "",
          htmlUrl: data.htmlUrl,
          assignees: data.assignees || [],
          estimate: data.estimate == null ? undefined : String(data.estimate),
          status: data.status,
        },
        position: { x: -9999, y: -9999 },
        anchor: { x: svgRect.left + x, y: svgRect.top + y },
      });
    },
    [svgRef],
  );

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
      displayLayout.links.map((link) => {
        const source = displayLayout.nodesById.get(link.sourceId)!;
        const target = displayLayout.nodesById.get(link.targetId)!;

        return {
          ...link,
          key: getEdgeKey(link.sourceId, link.targetId),
          geometry: getCachedEdgeGeometry(link, displayLayout),
          startColor: getNodeColor(source.data, statusColors, colorMap),
          endColor: getArrowEndColor(
            source.data,
            target.data,
            statusColors,
            colorMap,
          ),
        };
      }),
    [displayLayout, statusColors, colorMap],
  );

  // Dragged nodes are drawn last, so they pass over the others.
  const orderedNodes = useMemo(
    () =>
      drag
        ? [
            ...displayLayout.nodes.filter(({ id }) => !drag.ids.has(id)),
            ...displayLayout.nodes.filter(({ id }) => drag.ids.has(id)),
          ]
        : displayLayout.nodes,
    [displayLayout, drag],
  );

  useLayoutEffect(() => {
    lastFrameRef.current = { layout: displayLayout, edges };
  }, [displayLayout, edges]);

  const enterPlan = transition?.enter;

  const dropTargetRect = getDropTargetRect(layout, drag, !!snapToGrid);
  const selectionRect =
    lasso.lassoRect ||
    getSelectionOutline(layout, selectedIds, drag, !!snapToGrid);

  const edgeOpacity = (sourceId: string, targetId: string) =>
    relatedIds && hoveredId !== sourceId && hoveredId !== targetId
      ? FADED_OPACITY
      : 1;

  // The edge being retargeted is replaced by its preview.
  const isHiddenForRetarget = (sourceId: string, targetId: string) =>
    edit.drag?.kind === "retarget" &&
    edit.drag.sourceId === sourceId &&
    edit.drag.oldTargetId === targetId;

  const gridPatternId = "smallGrid";

  return (
    <Box position="relative" w="100%" h="100%">
      {layoutError && (
        <Text padding="20px" position="absolute">
          ❌ {layoutError.toString()}
        </Text>
      )}
      <svg
        id="zdg-graph"
        ref={zoom.svgRef}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          userSelect: "none",
          // Pointer drags are ours, not the browser's to scroll with.
          touchAction: "none",
          // Nothing to edit until the new graph has built.
          pointerEvents: transition ? "none" : undefined,
        }}
        // Stop the browser dragging issue links, which would cancel our drag.
        onDragStart={(event) => event.preventDefault()}
        className={
          [
            ctrlDown && "zdg-dependency-edit-mode",
            loading && animateGraphChanges && "zdg-loading",
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        onPointerDown={lasso.onBackgroundPointerDown}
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

        <g
          className="zdg-viewport"
          ref={viewportRef}
          transform={zoom.transform.toString()}
        >
          <rect
            className="zdg-background"
            width={layout.width}
            height={layout.height}
            fill={showGrid ? `url(#${gridPatternId})` : undefined}
            style={showGrid ? undefined : { fill: "var(--zdg-bg-transparent)" }}
          />

          {selectionRect && (
            <Outline className="zdg-lassoo" rect={selectionRect} />
          )}
          {dropTargetRect && (
            <Outline className="zdg-drop-target" rect={dropTargetRect} />
          )}

          {transition?.exit && (
            <ExitingGraph
              frame={transition.exit.frame}
              plan={transition.exit.plan}
              statusColors={statusColors}
              chosenIterationOutlineColor={chosenIterationOutlineColor}
              statusAbbreviations={statusAbbreviations}
              showIssueDetails={!!showIssueDetails}
              showIssueEstimates={!!showIssueEstimates}
              showIssueSprints={!!showIssueSprints}
            />
          )}

          <g className="zdg-edges">
            {edges.map(({ key, sourceId, targetId, geometry }) => (
              <EdgeLine
                key={key}
                sourceId={sourceId}
                targetId={targetId}
                geometry={geometry}
                opacity={edgeOpacity(sourceId, targetId)}
                hidden={isHiddenForRetarget(sourceId, targetId)}
                animationClassName={enterPlan && "zdg-line-enter"}
                animationStyle={getTimingStyle(enterPlan?.edges.get(key))}
              />
            ))}

            {/* Wide, invisible paths to make edges easy to hover in edit mode. */}
            <g className="zdg-line-hits">
              {edges.map(({ key, sourceId, targetId, geometry }) => (
                <path
                  key={key}
                  className="zdg-line-hit"
                  fill="none"
                  stroke="transparent"
                  strokeWidth={12}
                  d={geometry.d}
                  onPointerEnter={(event) =>
                    edit.onEdgeHitPointerEnter(
                      {
                        sourceId,
                        targetId,
                        tip: { x: geometry.tip[0], y: geometry.tip[1] },
                      },
                      event,
                    )
                  }
                  onPointerLeave={edit.onEdgeUiPointerLeave}
                />
              ))}
            </g>
          </g>

          <EditUnderlay layout={displayLayout} drag={edit.drag} />

          <g className="zdg-nodes">
            {orderedNodes.map(({ id, x, y, data }) => {
              const overlapOpacity = layout.overlapOpacities[id] || 1;
              const enterTiming = enterPlan?.nodes.get(id);

              return (
                <g
                  key={id}
                  className={enterTiming && "zdg-node-enter"}
                  style={
                    enterTiming && {
                      ...getTimingStyle(enterTiming),
                      transformOrigin: `${x}px ${y}px`,
                    }
                  }
                >
                  <GraphNode
                    data={data}
                    x={x}
                    y={y}
                    rectWidth={dims.rectWidth}
                    rectHeight={dims.rectHeight}
                    fill={getNodeColor(data, statusColors, colorMap)}
                    textColor={getNodeTextColor(data, statusColors, colorMap)}
                    chosenIterationOutlineColor={chosenIterationOutlineColor}
                    statusAbbreviations={statusAbbreviations}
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
                    isSelected={selectedIds.has(id)}
                    isDragging={!!drag?.ids.has(id)}
                    isSearchMatch={
                      focusedIssueId != null && String(focusedIssueId) === id
                    }
                    isDropTarget={edit.drag?.dropTargetId === id}
                    showDependencyHandle={
                      ctrlDown && hoveredId === id && !edit.drag && !drag
                    }
                    onPointerEnter={onNodePointerEnter}
                    onPointerLeave={onNodePointerLeave}
                    onPointerDown={onNodePointerDown}
                    onInfoIconClick={onInfoIconClick}
                    onDependencyHandlePointerDown={edit.onNodeHandlePointerDown}
                  />
                </g>
              );
            })}
          </g>

          <g className="zdg-graph-arrows">
            {edges.map(({ key, sourceId, targetId, geometry, endColor }) => {
              const enterTiming = enterPlan?.arrows.get(key);

              return (
                <g
                  key={key}
                  className={enterTiming && "zdg-arrow-enter"}
                  style={
                    enterTiming && {
                      ...getTimingStyle(enterTiming),
                      transformOrigin: `${geometry.tip[0]}px ${geometry.tip[1]}px`,
                    }
                  }
                >
                  <EdgeArrow
                    geometry={geometry}
                    color={endColor}
                    arrowSize={dims.arrowSize}
                    opacity={edgeOpacity(sourceId, targetId)}
                    hidden={isHiddenForRetarget(sourceId, targetId)}
                  />
                </g>
              );
            })}
          </g>

          <EditOverlay
            layout={displayLayout}
            drag={edit.drag}
            hoveredEdge={edit.hoveredEdge}
            onEdgeHandlePointerDown={edit.onEdgeHandlePointerDown}
            onEdgeDelete={edit.onEdgeDelete}
            onEdgeUiPointerLeave={edit.onEdgeUiPointerLeave}
          />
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
