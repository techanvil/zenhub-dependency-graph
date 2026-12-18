import {
  getArrowAngle,
  getArrowTip,
  getNodeBoundaryIntersection,
} from "./geometry";
import { DEPENDENCY_HANDLE_RADIUS } from "./GraphNode";
import { getArrowPath } from "./GraphEdge";
import type { GraphLayout } from "./layout";
import type { EditDrag, HoveredEdge } from "./hooks/useDependencyEdit";
import type { Point } from "./types";

/**
 * Where a preview edge from `sourceId` should end: at the drop target's arrow
 * position if there is one, otherwise at the pointer.
 */
function getPreviewEnd(
  layout: GraphLayout,
  drag: EditDrag,
  { toArrowBox }: { toArrowBox: boolean },
): Point {
  const source = layout.nodesById.get(drag.sourceId)!;
  const target = drag.dropTargetId
    ? layout.nodesById.get(drag.dropTargetId)
    : null;

  if (!target) {
    return drag.pointer;
  }

  if (toArrowBox) {
    const [x, y] = getArrowTip(source, target, layout.dims);
    return { x, y };
  }

  const [x, y] = getNodeBoundaryIntersection(
    { fromX: target.x, fromY: target.y, toX: source.x, toY: source.y },
    layout.dims,
  );
  return { x, y };
}

function getPreviewPath(layout: GraphLayout, sourceId: string, end: Point) {
  const source = layout.nodesById.get(sourceId)!;
  const [startX, startY] = getNodeBoundaryIntersection(
    { fromX: source.x, fromY: source.y, toX: end.x, toY: end.y },
    layout.dims,
  );

  return `M ${startX} ${startY} L ${end.x} ${end.y}`;
}

/** Drawn behind the nodes: the line being dragged out from a node. */
export function EditUnderlay({
  layout,
  drag,
}: {
  layout: GraphLayout;
  drag: EditDrag | null;
}) {
  return (
    <g className="zdg-edit-underlay">
      {drag?.kind === "create" && layout.nodesById.has(drag.sourceId) && (
        <path
          className="zdg-dependency-dragline"
          fill="none"
          d={getPreviewPath(
            layout,
            drag.sourceId,
            getPreviewEnd(layout, drag, { toArrowBox: false }),
          )}
        />
      )}
    </g>
  );
}

interface EditOverlayProps {
  layout: GraphLayout;
  drag: EditDrag | null;
  hoveredEdge: HoveredEdge | null;
  onEdgeHandlePointerDown: (event: React.PointerEvent) => void;
  onEdgeDelete: (event: React.MouseEvent) => void;
  onEdgeUiPointerLeave: (event: React.PointerEvent) => void;
}

/** Drawn above the nodes: handles, the delete button and edge previews. */
export function EditOverlay({
  layout,
  drag,
  hoveredEdge,
  onEdgeHandlePointerDown,
  onEdgeDelete,
  onEdgeUiPointerLeave,
}: EditOverlayProps) {
  const isRetargeting = drag?.kind === "retarget";
  const xHalf = DEPENDENCY_HANDLE_RADIUS * 0.4;

  let retargetPreview = null;

  if (isRetargeting && layout.nodesById.has(drag.sourceId)) {
    const source = layout.nodesById.get(drag.sourceId)!;
    const end = getPreviewEnd(layout, drag, { toArrowBox: true });

    retargetPreview = (
      <>
        <path
          className="zdg-dependency-edge-preview"
          fill="none"
          d={getPreviewPath(layout, drag.sourceId, end)}
        />
        <path
          className="zdg-dependency-edge-preview-arrow"
          d={getArrowPath(layout.dims.arrowSize)}
          transform={`translate(${end.x}, ${end.y}) rotate(${getArrowAngle(source, end)})`}
        />
      </>
    );
  }

  const edgeHandlePosition = isRetargeting ? drag.pointer : hoveredEdge?.tip;

  return (
    <g className="zdg-edit-overlay">
      {drag?.kind === "create" && (
        <circle
          className="zdg-dependency-handle zdg-dependency-handle-dragging"
          r={DEPENDENCY_HANDLE_RADIUS}
          cx={drag.pointer.x}
          cy={drag.pointer.y}
        />
      )}

      {retargetPreview}

      {hoveredEdge && edgeHandlePosition && (
        <circle
          className="zdg-dependency-edge-handle"
          r={DEPENDENCY_HANDLE_RADIUS}
          cx={edgeHandlePosition.x}
          cy={edgeHandlePosition.y}
          onPointerDown={onEdgeHandlePointerDown}
          onPointerLeave={onEdgeUiPointerLeave}
        />
      )}

      {hoveredEdge?.midpoint && !drag && (
        <g
          className="zdg-dependency-edge-delete"
          transform={`translate(${hoveredEdge.midpoint.x}, ${hoveredEdge.midpoint.y})`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onEdgeDelete}
          onPointerLeave={onEdgeUiPointerLeave}
        >
          <title>Delete dependency</title>
          {/* A generous click target, with the button the size of a handle. */}
          <circle
            className="zdg-dependency-edge-delete-hit"
            r={10}
            fill="transparent"
          />
          <circle
            className="zdg-dependency-edge-delete-bg"
            r={DEPENDENCY_HANDLE_RADIUS}
          />
          <path
            className="zdg-dependency-edge-delete-x"
            d={`M -${xHalf} -${xHalf} L ${xHalf} ${xHalf} M -${xHalf} ${xHalf} L ${xHalf} -${xHalf}`}
          />
        </g>
      )}
    </g>
  );
}
