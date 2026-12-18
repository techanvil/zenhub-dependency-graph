import { useCallback, useRef, useState } from "react";
import { pointer } from "d3";

import { toFixedDecimalPlaces } from "../geometry";
import { snapPoint, type DragOffset, type GraphLayout } from "../layout";
import type { CoordinateOverrides } from "../types";

export interface NodeDrag extends DragOffset {
  /** The node being dragged by the pointer. */
  anchorId: string;
  /** Whether the whole selection is being dragged. */
  isSelectionDrag: boolean;
}

interface UseNodeDragOptions {
  viewportRef: React.RefObject<SVGGElement>;
  layoutRef: React.MutableRefObject<GraphLayout>;
  selectedIdsRef: React.MutableRefObject<ReadonlySet<string>>;
  snapToGrid: boolean;
  onStart?: () => void;
  /** Called with the new positions of the dragged nodes. */
  onEnd: (positions: CoordinateOverrides) => void;
}

// Stops the click that follows a drag, so dropping a node on its issue number
// doesn't follow the link.
function suppressNextClick() {
  function onClick(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    cleanUp();
  }

  // If no click follows (e.g. the pointer was released outside the window),
  // stop waiting for one once the next interaction starts.
  function cleanUp() {
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("pointerdown", cleanUp, true);
  }

  window.addEventListener("click", onClick, true);
  window.addEventListener("pointerdown", cleanUp, true);
}

/**
 * Drag a node, or the whole selection if the node is selected.
 */
export function useNodeDrag({
  viewportRef,
  layoutRef,
  selectedIdsRef,
  snapToGrid,
  onStart,
  onEnd,
}: UseNodeDragOptions) {
  const [drag, setDrag] = useState<NodeDrag | null>(null);
  const isDraggingRef = useRef(false);

  // Kept current for the pointer handlers.
  const optionsRef = useRef({ snapToGrid, onStart, onEnd });
  optionsRef.current = { snapToGrid, onStart, onEnd };

  const onNodePointerDown = useCallback(
    (id: string, event: React.PointerEvent<SVGGElement>) => {
      // Ctrl is for editing dependencies, and Ctrl-drag pans. A second
      // finger is pinching (see `useZoom`).
      if (
        event.button !== 0 ||
        event.ctrlKey ||
        !event.isPrimary ||
        !viewportRef.current
      ) {
        return;
      }

      // Don't start a lasso as well.
      event.stopPropagation();

      // Capture on the svg rather than the node: the node is moved to the end
      // of the list to draw on top, and moving an element releases capture.
      const svg = event.currentTarget.ownerSVGElement;
      if (!svg) return;

      const viewport = viewportRef.current;
      const [startX, startY] = pointer(event.nativeEvent, viewport);
      const selectedIds = selectedIdsRef.current;
      const isSelectionDrag = selectedIds.has(id);
      const ids: ReadonlySet<string> = isSelectionDrag
        ? selectedIds
        : new Set([id]);

      svg.setPointerCapture(event.pointerId);

      let offset = { dx: 0, dy: 0 };
      let hasMoved = false;

      function onPointerMove(moveEvent: PointerEvent) {
        const [x, y] = pointer(moveEvent, viewport);
        offset = { dx: x - startX, dy: y - startY };

        if (!hasMoved) {
          hasMoved = true;
          isDraggingRef.current = true;
          optionsRef.current.onStart?.();
        }

        setDrag({ ids, ...offset, anchorId: id, isSelectionDrag });
      }

      function removeListeners() {
        svg!.removeEventListener("pointermove", onPointerMove);
        svg!.removeEventListener("pointerup", onPointerUp);
        svg!.removeEventListener("pointercancel", onPointerUp);
        svg!.removeEventListener("lostpointercapture", onPointerUp);
        window.removeEventListener("pointerdown", onOtherPointerDown, true);
      }

      // A second finger starts a pinch, which pans and zooms instead, so the
      // node goes back where it was.
      function onOtherPointerDown(downEvent: PointerEvent) {
        if (downEvent.pointerId === event.pointerId) return;

        removeListeners();
        if (svg!.hasPointerCapture(event.pointerId)) {
          svg!.releasePointerCapture(event.pointerId);
        }

        isDraggingRef.current = false;
        setDrag(null);
      }

      // Losing capture (e.g. to the browser) ends the drag too, rather than
      // leaving it stuck.
      function onPointerUp() {
        removeListeners();

        isDraggingRef.current = false;
        setDrag(null);

        if (!hasMoved) {
          return;
        }

        suppressNextClick();

        const { snapToGrid, onEnd } = optionsRef.current;
        const layout = layoutRef.current;
        const positions: CoordinateOverrides = {};

        ids.forEach((nodeId) => {
          const node = layout.nodesById.get(nodeId);
          if (!node) return;

          // Rounded to cut down on space when persisting the values.
          const moved = {
            x: toFixedDecimalPlaces(node.x + offset.dx, 1),
            y: toFixedDecimalPlaces(node.y + offset.dy, 1),
          };

          positions[nodeId] = snapPoint(moved, layout.dims, snapToGrid);
        });

        onEnd(positions);
      }

      svg.addEventListener("pointermove", onPointerMove);
      svg.addEventListener("pointerup", onPointerUp);
      svg.addEventListener("pointercancel", onPointerUp);
      svg.addEventListener("lostpointercapture", onPointerUp);
      if (event.pointerType === "touch") {
        window.addEventListener("pointerdown", onOtherPointerDown, true);
      }
    },
    [viewportRef, layoutRef, selectedIdsRef],
  );

  return { drag, isDraggingRef, onNodePointerDown };
}
