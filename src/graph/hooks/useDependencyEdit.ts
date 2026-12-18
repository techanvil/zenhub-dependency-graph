import { useCallback, useRef, useState } from "react";
import { pointer } from "d3";

import { isAncestorOfNode } from "../filters";
import { addDependency, removeDependency } from "../graph-edits";
import { DEPENDENCY_HANDLE_RADIUS } from "../GraphNode";
import type { GraphLayout } from "../layout";
import type { GraphData, GraphNodeData, Point } from "../types";

export interface EdgeRef {
  sourceId: string;
  targetId: string;
}

export type EditDrag =
  | {
      kind: "create";
      sourceId: string;
      pointer: Point;
      dropTargetId: string | null;
    }
  | {
      kind: "retarget";
      sourceId: string;
      oldTargetId: string;
      pointer: Point;
      dropTargetId: string | null;
    };

export interface HoveredEdge extends EdgeRef {
  /** Where the edge meets its arrow head, where the retarget handle goes. */
  tip: Point;
  /** The middle of the edge's path, where the delete button goes. */
  midpoint: Point | null;
}

interface UseDependencyEditOptions {
  svgRef: React.RefObject<SVGSVGElement>;
  viewportRef: React.RefObject<SVGGElement>;
  /** The layout as displayed. */
  layoutRef: React.MutableRefObject<GraphLayout>;
  graphDataRef: React.MutableRefObject<GraphData>;
  isBusy: () => boolean;
  /** Whether dependencies implied by longer paths are left out of the graph. */
  hideAncestorDependencies: boolean;
  /** Called with the edited graph data, before it's applied. */
  onEdit: (graphData: GraphData) => void;
}

// Elements making up the hovered edge's editing UI. Moving between them
// keeps the UI open.
const EDGE_UI_SELECTOR =
  ".zdg-line-hit, .zdg-dependency-edge-handle, .zdg-dependency-edge-delete, .zdg-arrow";

/**
 * Whether the edge from the source to the target is implied by a longer path,
 * through another of the target's parents. Those are the edges left out with
 * ancestor dependencies hidden (see `removeAncestors`).
 */
function isImpliedEdge(
  sourceId: string,
  target: GraphNodeData,
  data: GraphData,
) {
  return target.parentIds.some(
    (parentId) =>
      parentId !== sourceId && isAncestorOfNode(parentId, sourceId, data),
  );
}

function canAddEdge(sourceId: string, targetId: string, data: GraphData) {
  if (!sourceId || !targetId || sourceId === targetId) return false;

  const target = data.find(({ id }) => id === targetId);
  if (!target) return false;

  if ((target.parentIds || []).includes(sourceId)) return false;

  // Prevent cycles: disallow if the target is already an ancestor of the source.
  if (isAncestorOfNode(sourceId, targetId, data)) return false;

  return true;
}

/**
 * The node whose box contains the point, preferring the top-most.
 */
function findNodeAtPoint(
  layout: GraphLayout,
  { x, y }: Point,
  excludeId: string,
) {
  const { rectWidth, rectHeight } = layout.dims;

  for (let i = layout.nodes.length - 1; i >= 0; i--) {
    const node = layout.nodes[i];
    if (node.id === excludeId) continue;

    if (
      x >= node.x - rectWidth / 2 &&
      x <= node.x + rectWidth / 2 &&
      y >= node.y - rectHeight / 2 &&
      y <= node.y + rectHeight / 2
    ) {
      return node.id;
    }
  }

  return null;
}

/**
 * Editing dependencies, with Ctrl held:
 * - Drag the handle below a node to another node, to make the first block it.
 * - Drag the handle at the end of an edge to another node, to retarget it.
 * - Click the button in the middle of an edge to delete it.
 *
 * Edits only change the graph in memory; they're applied to the service
 * separately.
 */
export function useDependencyEdit({
  svgRef,
  viewportRef,
  layoutRef,
  graphDataRef,
  isBusy,
  hideAncestorDependencies,
  onEdit,
}: UseDependencyEditOptions) {
  const [drag, setDrag] = useState<EditDrag | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<HoveredEdge | null>(null);
  const isEditDraggingRef = useRef(false);

  const optionsRef = useRef({ onEdit, isBusy, hideAncestorDependencies });
  optionsRef.current = { onEdit, isBusy, hideAncestorDependencies };

  const applyEdit = useCallback(
    // The edit returns the edited graph, or null if there's no edit to make.
    (edit: (data: GraphData) => GraphData | null) => {
      const updated = edit(graphDataRef.current);

      if (!updated || updated === graphDataRef.current) {
        return;
      }

      optionsRef.current.onEdit(updated);
    },
    [graphDataRef],
  );

  const hideEdgeUi = useCallback(() => setHoveredEdge(null), []);

  /** Follows the pointer until it's released, then calls `onEnd`. */
  const trackDrag = useCallback(
    (
      event: React.PointerEvent,
      excludeId: string,
      start: EditDrag,
      onEnd: (dropTargetId: string | null, ctrlKey: boolean) => void,
    ) => {
      const svg = svgRef.current;
      const viewport = viewportRef.current;
      if (!svg || !viewport) return;

      event.stopPropagation();
      event.preventDefault();

      svg.setPointerCapture(event.pointerId);
      isEditDraggingRef.current = true;
      setDrag(start);

      let current = start;

      function onPointerMove(moveEvent: PointerEvent) {
        // Letting go of Ctrl freezes the drag, and it's cancelled on release.
        if (!moveEvent.ctrlKey) return;

        const [x, y] = pointer(moveEvent, viewport);
        current = {
          ...current,
          pointer: { x, y },
          dropTargetId: findNodeAtPoint(layoutRef.current, { x, y }, excludeId),
        };
        setDrag(current);
      }

      function onPointerUp(upEvent: PointerEvent) {
        svg!.removeEventListener("pointermove", onPointerMove);
        svg!.removeEventListener("pointerup", onPointerUp);
        svg!.removeEventListener("pointercancel", onPointerUp);
        svg!.removeEventListener("lostpointercapture", onPointerUp);

        isEditDraggingRef.current = false;
        setDrag(null);
        hideEdgeUi();

        onEnd(
          upEvent.type === "pointerup" ? current.dropTargetId : null,
          upEvent.ctrlKey,
        );
      }

      svg.addEventListener("pointermove", onPointerMove);
      svg.addEventListener("pointerup", onPointerUp);
      svg.addEventListener("pointercancel", onPointerUp);
      svg.addEventListener("lostpointercapture", onPointerUp);
    },
    [svgRef, viewportRef, layoutRef, hideEdgeUi],
  );

  const onNodeHandlePointerDown = useCallback(
    (sourceId: string, event: React.PointerEvent) => {
      if (!event.ctrlKey || optionsRef.current.isBusy()) return;

      const source = layoutRef.current.nodesById.get(sourceId);
      if (!source) return;

      trackDrag(
        event,
        sourceId,
        {
          kind: "create",
          sourceId,
          pointer: {
            x: source.x,
            y:
              source.y +
              layoutRef.current.dims.rectHeight / 2 +
              DEPENDENCY_HANDLE_RADIUS,
          },
          dropTargetId: null,
        },
        (targetId, ctrlKey) => {
          if (!ctrlKey || !targetId) return;

          applyEdit((data) => {
            if (!canAddEdge(sourceId, targetId, data)) return null;

            return addDependency(data, sourceId, targetId);
          });
        },
      );
    },
    [layoutRef, trackDrag, applyEdit],
  );

  const onEdgeHandlePointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (!event.ctrlKey || !hoveredEdge) return;

      const { sourceId, targetId: oldTargetId } = hoveredEdge;

      trackDrag(
        event,
        sourceId,
        {
          kind: "retarget",
          sourceId,
          oldTargetId,
          pointer: hoveredEdge.tip,
          dropTargetId: null,
        },
        (newTargetId) => {
          if (!newTargetId || newTargetId === oldTargetId) return;

          applyEdit((data) => {
            const { hideAncestorDependencies } = optionsRef.current;
            if (
              !data.some(({ id }) => id === oldTargetId) ||
              !data.some(({ id }) => id === newTargetId)
            ) {
              return null;
            }

            // Checked against the graph without the old edge, which may be
            // what implies an edge to the new target.
            const withoutOld = removeDependency(data, sourceId, oldTargetId);
            const newTarget = withoutOld.find(({ id }) => id === newTargetId)!;

            // With ancestor dependencies hidden, the new target may already
            // depend on the source without showing it. Removing the old edge
            // is the whole edit, if that makes the existing edge show.
            if (
              hideAncestorDependencies &&
              newTarget.parentIds.includes(sourceId)
            ) {
              return isImpliedEdge(sourceId, newTarget, withoutOld)
                ? null
                : withoutOld;
            }

            if (!canAddEdge(sourceId, newTargetId, withoutOld)) return null;

            return addDependency(withoutOld, sourceId, newTargetId);
          });
        },
      );
    },
    [hoveredEdge, trackDrag, applyEdit],
  );

  const onEdgeDelete = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();

      if (!hoveredEdge || isEditDraggingRef.current) return;

      const { sourceId, targetId } = hoveredEdge;
      hideEdgeUi();

      applyEdit((data) => {
        if (!data.some(({ id }) => id === targetId)) return null;

        return removeDependency(data, sourceId, targetId);
      });
    },
    [hoveredEdge, hideEdgeUi, applyEdit],
  );

  const onEdgeHitPointerEnter = useCallback(
    (
      edge: EdgeRef & { tip: Point },
      event: React.PointerEvent<SVGPathElement>,
    ) => {
      if (
        !event.ctrlKey ||
        isEditDraggingRef.current ||
        optionsRef.current.isBusy()
      ) {
        return;
      }

      let midpoint: Point | null = null;

      try {
        const path = event.currentTarget;
        const length = path.getTotalLength();

        if (Number.isFinite(length) && length > 0) {
          const { x, y } = path.getPointAtLength(length / 2);
          midpoint = { x, y };
        }
      } catch {
        // No midpoint, so no delete button.
      }

      setHoveredEdge({ ...edge, midpoint });
    },
    [],
  );

  const onEdgeUiPointerLeave = useCallback(
    (event: React.PointerEvent) => {
      if (isEditDraggingRef.current) return;

      const next = event.relatedTarget as Element | null;
      if (next?.closest?.(EDGE_UI_SELECTOR)) return;

      hideEdgeUi();
    },
    [hideEdgeUi],
  );

  return {
    drag,
    hoveredEdge,
    isEditDraggingRef,
    hideEdgeUi,
    onNodeHandlePointerDown,
    onEdgeHandlePointerDown,
    onEdgeDelete,
    onEdgeHitPointerEnter,
    onEdgeUiPointerLeave,
  };
}
