import { memo } from "react";

import { pipelineAbbreviations } from "./constants";
import { getCombinedSprints } from "./geometry";
import { createMeasurer, truncate, wrapLines } from "./text";
import type { GraphNodeData } from "./types";

const padding = 3;

function getPipelineAbbreviation(pipelineName: string) {
  return (
    pipelineAbbreviations[pipelineName] ||
    (pipelineName.match(/\b([A-Za-z0-9])/g) || []).join("").toUpperCase()
  );
}

interface NodeContentProps {
  data: GraphNodeData;
  rectWidth: number;
  rectHeight: number;
  textColor: string;
  showIssueEstimates: boolean;
  showIssueSprints: boolean;
}

interface LabelProps {
  x?: number;
  y: number;
  size: number;
  bold?: boolean;
  anchor?: "start" | "middle" | "end";
  fill: string;
  children: React.ReactNode;
}

function Label({
  x = 0,
  y,
  size,
  bold,
  anchor = "start",
  fill,
  children,
}: LabelProps) {
  return (
    <text
      x={x}
      y={y}
      fontFamily="sans-serif"
      fontSize={size}
      fontWeight={bold ? "bold" : undefined}
      textAnchor={anchor}
      alignmentBaseline="middle"
      style={{ fill }}
    >
      {children}
    </text>
  );
}

export const SimpleNodeContent = memo(function SimpleNodeContent({
  data,
  rectWidth,
  rectHeight,
  textColor,
  showIssueEstimates,
  showIssueSprints,
}: NodeContentProps) {
  const left = -rectWidth / 2 + padding;
  const right = rectWidth / 2 - padding;
  const pipelineNameRowY = rectHeight / 2 - 5;

  return (
    <>
      {showIssueSprints && (
        <Label x={left} y={-rectHeight / 2 + 6} size={6} fill={textColor}>
          {getCombinedSprints(data.sprints)}
        </Label>
      )}

      <a href={data.htmlUrl}>
        <Label
          y={showIssueSprints ? 2 : 0}
          size={20}
          bold
          anchor="middle"
          fill={textColor}
        >
          {data.id}
        </Label>
      </a>

      {showIssueEstimates && (
        <Label x={left} y={pipelineNameRowY} size={8} fill={textColor}>
          {data.estimate}
        </Label>
      )}

      <Label
        x={right}
        y={pipelineNameRowY}
        size={8}
        bold
        anchor="end"
        fill={textColor}
      >
        {getPipelineAbbreviation(data.pipelineName)}
      </Label>

      {data.isNonEpicIssue && (
        <Label
          y={pipelineNameRowY}
          size={5}
          bold
          anchor="middle"
          fill={textColor}
        >
          External
        </Label>
      )}
    </>
  );
});

const measureTitle = createMeasurer({ size: 5 });
const measureAssignees = createMeasurer({ size: 4 });
const titleLineHeight = 1.1; // ems

export const DetailedNodeContent = memo(function DetailedNodeContent({
  data,
  rectWidth,
  rectHeight,
  textColor,
  showIssueEstimates,
  showIssueSprints,
}: NodeContentProps) {
  const left = -rectWidth / 2 + padding;
  const right = rectWidth / 2 - padding;
  const textWidth = rectWidth - padding * 2;
  const issueNumberRowY = showIssueSprints ? 11 : rectHeight / 2 - 5;
  const titleY = -rectHeight / 2 + 6;

  const titleLines = wrapLines(data.title, textWidth, 3, measureTitle);

  return (
    <>
      <a href={data.htmlUrl}>
        <text
          x={left}
          y={titleY}
          fontFamily="sans-serif"
          fontSize={5}
          textAnchor="start"
          alignmentBaseline="middle"
          style={{ fill: textColor }}
        >
          {titleLines.map((line, i) => (
            <tspan key={i} x={left} y={titleY} dy={`${i * titleLineHeight}em`}>
              {line}
            </tspan>
          ))}
        </text>
      </a>

      <Label x={left} y={5} size={4} fill={textColor}>
        {truncate(data.assignees.join(", "), textWidth, measureAssignees)}
      </Label>

      {showIssueEstimates && (
        <Label x={right} y={5} size={5} anchor="end" fill={textColor}>
          {data.estimate}
        </Label>
      )}

      <a href={data.htmlUrl}>
        <Label x={left} y={issueNumberRowY} size={5} bold fill={textColor}>
          {data.id}
        </Label>
      </a>

      <Label
        x={right}
        y={issueNumberRowY}
        size={5}
        bold
        anchor="end"
        fill={textColor}
      >
        {getPipelineAbbreviation(data.pipelineName)}
      </Label>

      {data.isNonEpicIssue && (
        <Label
          y={issueNumberRowY}
          size={5}
          bold
          anchor="middle"
          fill={textColor}
        >
          External
        </Label>
      )}

      {showIssueSprints && (
        <Label x={left} y={rectHeight / 2 - 5} size={5} fill={textColor}>
          {getCombinedSprints(data.sprints)}
        </Label>
      )}
    </>
  );
});
