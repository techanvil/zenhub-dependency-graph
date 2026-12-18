import { useCallback, useRef, useState } from "react";
import { pointer } from "d3";

import type { GraphLayout } from "../layout";
import type { Point } from "../types";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface UseLassoOptions {
  viewportRef: React.RefObject<SVGGElement>;
  layoutRef: React.MutableRefObject<GraphLayout>;
  onStart?: () => void;
}

function normaliseRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

function getNodesInRect(layout: GraphLayout, rect: Rect) {
  const ids = new Set<string>();

  layout.nodes.forEach(({ id, x, y }) => {
    if (
      x >= rect.x &&
      x <= rect.x + rect.width &&
      y >= rect.y &&
      y <= rect.y + rect.height
    ) {
      ids.add(id);
    }
  });

  return ids;
}

/**
 * The box around a set of nodes, with half a node's layout cell of padding.
 */
export function getSelectionRect(
  layout: GraphLayout,
  ids: ReadonlySet<string>,
  offset: Point = { x: 0, y: 0 },
): Rect | null {
  let startX = Infinity;
  let startY = Infinity;
  let endX = -Infinity;
  let endY = -Infinity;

  ids.forEach((id) => {
    const node = layout.nodesById.get(id);
    if (!node) return;

    startX = Math.min(startX, node.x);
    startY = Math.min(startY, node.y);
    endX = Math.max(endX, node.x);
    endY = Math.max(endY, node.y);
  });

  if (startX === Infinity) {
    return null;
  }

  const { nodeWidth, nodeHeight } = layout.dims;

  return {
    x: startX + offset.x - nodeWidth / 2,
    y: startY + offset.y - nodeHeight / 2,
    width: endX - startX + nodeWidth,
    height: endY - startY + nodeHeight,
  };
}

const emptySelection: ReadonlySet<string> = new Set();

// How far, in screen pixels, a finger can move and still tap.
const TAP_SLOP = 10;

/**
 * Calls `onTap` if the touch is let go of without moving, and without another
 * finger going down, which would make it a pinch.
 */
function watchForTap(event: React.PointerEvent, onTap: () => void) {
  const { pointerId, clientX, clientY } = event;

  function onPointerMove(moveEvent: PointerEvent) {
    if (
      moveEvent.pointerId === pointerId &&
      Math.hypot(moveEvent.clientX - clientX, moveEvent.clientY - clientY) >
        TAP_SLOP
    ) {
      cleanUp();
    }
  }

  function onPointerUp(upEvent: PointerEvent) {
    if (upEvent.pointerId !== pointerId) return;

    cleanUp();
    if (upEvent.type === "pointerup") {
      onTap();
    }
  }

  function cleanUp() {
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("pointerup", onPointerUp, true);
    window.removeEventListener("pointercancel", onPointerUp, true);
    window.removeEventListener("pointerdown", cleanUp, true);
  }

  window.addEventListener("pointermove", onPointerMove, true);
  window.addEventListener("pointerup", onPointerUp, true);
  window.addEventListener("pointercancel", onPointerUp, true);
  window.addEventListener("pointerdown", cleanUp, true);
}

/**
 * Drag on the graph background to select the nodes inside a box. A click on
 * the background clears the selection. Touch drags on the background pan
 * instead.
 */
export function useLasso({ viewportRef, layoutRef, onStart }: UseLassoOptions) {
  const [selectedIds, setSelectedIds] =
    useState<ReadonlySet<string>>(emptySelection);
  // The box being drawn, while lassoing.
  const [lassoRect, setLassoRect] = useState<Rect | null>(null);
  const isLassoingRef = useRef(false);

  const clearSelection = useCallback(() => {
    setSelectedIds(emptySelection);
    setLassoRect(null);
  }, []);

  const onBackgroundPointerDown = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      // Modifier drags pan instead (see `useZoom`).
      if (
        event.button !== 0 ||
        event.altKey ||
        event.shiftKey ||
        event.ctrlKey ||
        !viewportRef.current
      ) {
        return;
      }

      // A touch on the background pans (see `useZoom`), so it doesn't lasso
      // too. A tap still clears the selection.
      if (event.pointerType === "touch") {
        if (event.isPrimary) {
          watchForTap(event, clearSelection);
        }
        return;
      }

      const svg = event.currentTarget;
      const viewport = viewportRef.current;
      const [startX, startY] = pointer(event.nativeEvent, viewport);
      const start = { x: startX, y: startY };

      clearSelection();
      svg.setPointerCapture(event.pointerId);

      let hasMoved = false;

      function onPointerMove(moveEvent: PointerEvent) {
        if (!hasMoved) {
          hasMoved = true;
          isLassoingRef.current = true;
          onStart?.();
        }

        const [x, y] = pointer(moveEvent, viewport);
        const rect = normaliseRect(start, { x, y });

        setLassoRect(rect);
        setSelectedIds(getNodesInRect(layoutRef.current, rect));
      }

      function onPointerUp() {
        svg.removeEventListener("pointermove", onPointerMove);
        svg.removeEventListener("pointerup", onPointerUp);
        svg.removeEventListener("pointercancel", onPointerUp);
        svg.removeEventListener("lostpointercapture", onPointerUp);

        isLassoingRef.current = false;
        // From now on the box fits the selected nodes.
        setLassoRect(null);
      }

      svg.addEventListener("pointermove", onPointerMove);
      svg.addEventListener("pointerup", onPointerUp);
      svg.addEventListener("pointercancel", onPointerUp);
      svg.addEventListener("lostpointercapture", onPointerUp);
    },
    [viewportRef, layoutRef, clearSelection, onStart],
  );

  return {
    selectedIds,
    lassoRect,
    isLassoingRef,
    clearSelection,
    onBackgroundPointerDown,
  };
}
