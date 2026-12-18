import { memo } from "react";

import { DetailedNodeContent, SimpleNodeContent } from "./NodeContent";
import type { GraphNodeData, StatusAbbreviations } from "./types";

export const INFO_ICON_RADIUS = 7;
const INFO_ICON_GAP = 3;
export const DEPENDENCY_HANDLE_RADIUS = 6;

export interface GraphNodeProps {
  data: GraphNodeData;
  x: number;
  y: number;
  rectWidth: number;
  rectHeight: number;
  fill: string | undefined;
  textColor: string;
  chosenIterationOutlineColor: string;
  statusAbbreviations: StatusAbbreviations;
  opacity: number;
  showIssueDetails: boolean;
  showIssueEstimates: boolean;
  showIssueSprints: boolean;
  showInfoIcon: boolean;
  infoIconVisible: boolean;
  isSelected: boolean;
  isDragging: boolean;
  isSearchMatch: boolean;
  isDropTarget: boolean;
  showDependencyHandle: boolean;
  onPointerEnter?: (id: string, event: React.PointerEvent) => void;
  onPointerLeave?: (id: string, event: React.PointerEvent) => void;
  onPointerDown?: (id: string, event: React.PointerEvent<SVGGElement>) => void;
  onInfoIconClick?: (id: string, event: React.MouseEvent) => void;
  onDependencyHandlePointerDown?: (
    id: string,
    event: React.PointerEvent,
  ) => void;
}

function classNames(...names: (string | false | null | undefined)[]) {
  return names.filter(Boolean).join(" ");
}

/**
 * One issue on the graph, centred on (x, y).
 */
export const GraphNode = memo(function GraphNode({
  data,
  x,
  y,
  rectWidth,
  rectHeight,
  fill,
  textColor,
  chosenIterationOutlineColor,
  statusAbbreviations,
  opacity,
  showIssueDetails,
  showIssueEstimates,
  showIssueSprints,
  showInfoIcon,
  infoIconVisible,
  isSelected,
  isDragging,
  isSearchMatch,
  isDropTarget,
  showDependencyHandle,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onInfoIconClick,
  onDependencyHandlePointerDown,
}: GraphNodeProps) {
  const { id } = data;
  const rectProps = {
    width: rectWidth,
    height: rectHeight,
    rx: 5,
    ry: 5,
    x: -rectWidth / 2,
    y: -rectHeight / 2,
  };

  const borderRectWidth = rectWidth + 3;
  const borderRectHeight = rectHeight + 3;

  const Content = showIssueDetails ? DetailedNodeContent : SimpleNodeContent;

  const iconOffsetX = rectWidth / 2 + INFO_ICON_RADIUS + INFO_ICON_GAP;

  return (
    <g
      className={classNames(
        "zdg-node",
        isSelected && "zdg-lassooed",
        isDragging && "dragging",
        isSearchMatch && "zdg-search-match",
        isDropTarget && "zdg-dependency-drop-hover",
        showDependencyHandle && "zdg-dependency-handle-visible",
      )}
      data-issue-id={id}
      transform={`translate(${x}, ${y})`}
      onPointerEnter={onPointerEnter && ((e) => onPointerEnter(id, e))}
      onPointerLeave={onPointerLeave && ((e) => onPointerLeave(id, e))}
      onPointerDown={onPointerDown && ((e) => onPointerDown(id, e))}
    >
      {/* A background which keeps full opacity, so edges don't show through faded nodes. */}
      <rect {...rectProps} style={{ fill: "var(--zdg-node-bg)" }} />

      <g className={`zdg-issue zdg-issue-${id}`} opacity={opacity}>
        {data.isInChosenIteration && (
          <rect
            width={borderRectWidth}
            height={borderRectHeight}
            rx={5}
            ry={5}
            x={-borderRectWidth / 2}
            y={-borderRectHeight / 2}
            fill={chosenIterationOutlineColor}
          />
        )}

        <rect {...rectProps} fill={fill} />

        <Content
          data={data}
          rectWidth={rectWidth}
          rectHeight={rectHeight}
          textColor={textColor}
          showIssueEstimates={showIssueEstimates}
          showIssueSprints={showIssueSprints}
          statusAbbreviations={statusAbbreviations}
        />
      </g>

      {showInfoIcon && (
        <g
          className="zdg-info-icon"
          opacity={infoIconVisible ? 1 : 0}
          pointerEvents={infoIconVisible ? "all" : "none"}
          cursor="pointer"
          transform={`translate(${iconOffsetX}, 0)`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onInfoIconClick?.(id, e);
          }}
        >
          {/* Bridges the gap to the node, so moving onto the icon keeps the hover. */}
          <rect
            x={-(INFO_ICON_RADIUS + INFO_ICON_GAP)}
            y={-INFO_ICON_RADIUS}
            width={INFO_ICON_RADIUS + INFO_ICON_GAP}
            height={INFO_ICON_RADIUS * 2}
            fill="transparent"
          />
          <circle
            r={INFO_ICON_RADIUS}
            strokeWidth={1}
            style={{
              fill: "var(--zdg-info-icon-bg)",
              stroke: "var(--zdg-info-icon-stroke)",
            }}
          />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="10px"
            fontWeight="bold"
            pointerEvents="none"
            style={{ fill: "var(--zdg-info-icon-text)" }}
          >
            i
          </text>
        </g>
      )}

      {onDependencyHandlePointerDown && (
        <g className="zdg-dependency-handles" aria-hidden="true">
          <circle
            className="zdg-dependency-handle"
            r={DEPENDENCY_HANDLE_RADIUS}
            cx={0}
            // Below the node, for an intuitive "drag down" affordance. Touching
            // the node, so there's no gap that would lose the hover.
            cy={rectHeight / 2 + DEPENDENCY_HANDLE_RADIUS}
            onPointerDown={(e) => onDependencyHandlePointerDown(id, e)}
          />
        </g>
      )}
    </g>
  );
});
