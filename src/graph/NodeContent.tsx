import { memo } from "react";

import { getCombinedIterations } from "./geometry";
import { createMeasurer, truncate, wrapLines } from "./text";
import type { GraphNodeData, StatusAbbreviations } from "./types";

const padding = 3;

/** The status's abbreviation, or else its initials. */
export function getStatusAbbreviation(
  status: string,
  abbreviations: StatusAbbreviations,
) {
  return (
    abbreviations[status] ||
    (status.match(/\b([A-Za-z0-9])/g) || []).join("").toUpperCase()
  );
}

interface NodeContentProps {
  data: GraphNodeData;
  rectWidth: number;
  rectHeight: number;
  textColor: string;
  showIssueEstimates: boolean;
  showIssueSprints: boolean;
  statusAbbreviations: StatusAbbreviations;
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
  statusAbbreviations,
}: NodeContentProps) {
  const left = -rectWidth / 2 + padding;
  const right = rectWidth / 2 - padding;
  const statusRowY = rectHeight / 2 - 5;

  return (
    <>
      {showIssueSprints && (
        <Label x={left} y={-rectHeight / 2 + 6} size={6} fill={textColor}>
          {getCombinedIterations(data.iterations)}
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
          {data.displayId}
        </Label>
      </a>

      {showIssueEstimates && (
        <Label x={left} y={statusRowY} size={8} fill={textColor}>
          {data.estimate}
        </Label>
      )}

      <Label
        x={right}
        y={statusRowY}
        size={8}
        bold
        anchor="end"
        fill={textColor}
      >
        {getStatusAbbreviation(data.status, statusAbbreviations)}
      </Label>

      {data.isExternal && (
        <Label y={statusRowY} size={5} bold anchor="middle" fill={textColor}>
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
  statusAbbreviations,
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
          {data.displayId}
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
        {getStatusAbbreviation(data.status, statusAbbreviations)}
      </Label>

      {data.isExternal && (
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
          {getCombinedIterations(data.iterations)}
        </Label>
      )}
    </>
  );
});
