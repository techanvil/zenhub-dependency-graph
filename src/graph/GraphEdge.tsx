import { memo } from "react";
import { symbol, symbolTriangle } from "d3";

import type { EdgeGeometry } from "./geometry";

export function getEdgeKey(sourceId: string, targetId: string) {
  return `${sourceId}--${targetId}`;
}

// Prefix with a letter so the id is a valid CSS selector. A graph drawn
// alongside the main one, such as an exiting one, passes its own prefix so its
// lines don't pick up the main graph's gradients for the same edge.
export function getGradientId(
  sourceId: string,
  targetId: string,
  prefix = "s",
) {
  return encodeURIComponent(`${prefix}-${getEdgeKey(sourceId, targetId)}`);
}

export interface EdgeProps {
  sourceId: string;
  targetId: string;
  geometry: EdgeGeometry;
  startColor: string | undefined;
  endColor: string | undefined;
  opacity: number;
  hidden?: boolean;
  /** Prefix for the gradient id; see getGradientId. */
  gradientIdPrefix?: string;
}

export const EdgeGradient = memo(function EdgeGradient({
  sourceId,
  targetId,
  geometry,
  startColor,
  endColor,
  gradientIdPrefix,
}: Omit<EdgeProps, "opacity">) {
  const { x1, y1, x2, y2 } = geometry.gradient;

  return (
    <linearGradient
      id={getGradientId(sourceId, targetId, gradientIdPrefix)}
      gradientUnits="userSpaceOnUse"
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
    >
      <stop offset="0%" stopColor={startColor} />
      <stop offset="100%" stopColor={endColor} />
    </linearGradient>
  );
});

export const EdgeLine = memo(function EdgeLine({
  sourceId,
  targetId,
  geometry,
  opacity,
  hidden,
  gradientIdPrefix,
  animationClassName,
  animationStyle,
}: Omit<EdgeProps, "startColor" | "endColor"> & {
  /** Draws or retracts the line, its length taken as 1 for the dashes. */
  animationClassName?: string;
  animationStyle?: React.CSSProperties;
}) {
  return (
    <path
      className={
        animationClassName ? `zdg-line ${animationClassName}` : "zdg-line"
      }
      d={geometry.d}
      fill="none"
      strokeWidth={3}
      stroke={`url(#${getGradientId(sourceId, targetId, gradientIdPrefix)})`}
      opacity={opacity}
      pathLength={animationClassName ? 1 : undefined}
      style={{
        ...animationStyle,
        ...(hidden ? { visibility: "hidden" } : undefined),
      }}
    />
  );
});

const arrowPaths = new Map<number, string>();

export function getArrowPath(arrowSize: number) {
  let path = arrowPaths.get(arrowSize);

  if (!path) {
    path = symbol().type(symbolTriangle).size(arrowSize)() || "";
    arrowPaths.set(arrowSize, path);
  }

  return path;
}

export const EdgeArrow = memo(function EdgeArrow({
  geometry,
  color,
  arrowSize,
  opacity,
  hidden,
}: {
  geometry: EdgeGeometry;
  color: string | undefined;
  arrowSize: number;
  opacity: number;
  hidden?: boolean;
}) {
  return (
    <path
      className="zdg-arrow"
      d={getArrowPath(arrowSize)}
      transform={geometry.arrowTransform}
      fill={color}
      opacity={opacity}
      style={hidden ? { visibility: "hidden" } : undefined}
    />
  );
});
