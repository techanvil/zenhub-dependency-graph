import { memo } from "react";

import { getNodeColor, getNodeTextColor, type EdgeGeometry } from "./geometry";
import { EdgeArrow, EdgeGradient, EdgeLine } from "./GraphEdge";
import { GraphNode } from "./GraphNode";
import type { GraphLayout } from "./layout";
import { getTimingStyle, type GraphTransitionPlan } from "./transition";
import type { StatusAbbreviations, StatusColors } from "./types";

// Keeps the old graph's gradients apart from the new graph's for shared edges.
const EXITING_GRADIENT_PREFIX = "x";

export interface FrameEdge {
  key: string;
  sourceId: string;
  targetId: string;
  geometry: EdgeGeometry;
  startColor: string | undefined;
  endColor: string | undefined;
}

/** What the graph last showed, kept so it can animate away. */
export interface GraphFrame {
  layout: GraphLayout;
  edges: FrameEdge[];
}

interface ExitingGraphProps {
  frame: GraphFrame;
  plan: GraphTransitionPlan;
  statusColors: StatusColors;
  chosenIterationOutlineColor: string;
  statusAbbreviations: StatusAbbreviations;
  showIssueDetails: boolean;
  showIssueEstimates: boolean;
  showIssueSprints: boolean;
}

/**
 * The previous graph, unwinding from the bottom up while the next one
 * builds. It's only for show: it takes no pointer events.
 */
export const ExitingGraph = memo(function ExitingGraph({
  frame,
  plan,
  statusColors,
  chosenIterationOutlineColor,
  statusAbbreviations,
  showIssueDetails,
  showIssueEstimates,
  showIssueSprints,
}: ExitingGraphProps) {
  const { layout, edges } = frame;
  const { dims, colorMap } = layout;

  return (
    <g className="zdg-exiting" pointerEvents="none" aria-hidden="true">
      <defs>
        {edges.map(
          ({ key, sourceId, targetId, geometry, startColor, endColor }) => (
            <EdgeGradient
              key={key}
              sourceId={sourceId}
              targetId={targetId}
              geometry={geometry}
              startColor={startColor}
              endColor={endColor}
              gradientIdPrefix={EXITING_GRADIENT_PREFIX}
            />
          ),
        )}
      </defs>

      {edges.map(({ key, sourceId, targetId, geometry }) => (
        <EdgeLine
          key={key}
          sourceId={sourceId}
          targetId={targetId}
          geometry={geometry}
          gradientIdPrefix={EXITING_GRADIENT_PREFIX}
          opacity={1}
          animationClassName="zdg-line-exit"
          animationStyle={getTimingStyle(plan.edges.get(key))}
        />
      ))}

      {layout.nodes.map(({ id, x, y, data }) => (
        <g
          key={id}
          className="zdg-node-exit"
          style={{
            ...getTimingStyle(plan.nodes.get(id)),
            transformOrigin: `${x}px ${y}px`,
          }}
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
            opacity={layout.overlapOpacities[id] || 1}
            showIssueDetails={showIssueDetails}
            showIssueEstimates={showIssueEstimates}
            showIssueSprints={showIssueSprints}
            showInfoIcon={false}
            infoIconVisible={false}
            isSelected={false}
            isDragging={false}
            isSearchMatch={false}
            isDropTarget={false}
            showDependencyHandle={false}
          />
        </g>
      ))}

      {edges.map(({ key, geometry, endColor }) => (
        <g
          key={key}
          className="zdg-arrow-exit"
          style={getTimingStyle(plan.arrows.get(key))}
        >
          <EdgeArrow
            geometry={geometry}
            color={endColor}
            arrowSize={dims.arrowSize}
            opacity={1}
          />
        </g>
      ))}
    </g>
  );
});
