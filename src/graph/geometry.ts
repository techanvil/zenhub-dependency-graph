import { line as d3Line, curveCatmullRom } from "d3";

import type {
  GraphDimensions,
  GraphNodeData,
  StatusColors,
  Point,
} from "./types";

type ColorMap = Map<string, string>;

export function getNodeColor(
  data: GraphNodeData,
  statusColors: StatusColors,
  colorMap: ColorMap,
): string | undefined {
  return statusColors[data.status] || colorMap.get(data.id);
}

function getRelativeLuminance(hex: string) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const linearize = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastingTextColor(bgColor: string | undefined) {
  if (!bgColor) return "var(--zdg-node-text)";
  return getRelativeLuminance(bgColor) > 0.179 ? "#000000" : "#ffffff";
}

export function getNodeTextColor(
  data: GraphNodeData,
  statusColors: StatusColors,
  colorMap: ColorMap,
) {
  return getContrastingTextColor(getNodeColor(data, statusColors, colorMap));
}

export function getArrowEndColor(
  source: GraphNodeData,
  target: GraphNodeData,
  statusColors: StatusColors,
  colorMap: ColorMap,
) {
  if (!source.isExternal && target.isExternal) {
    return "tomato";
  }

  return getNodeColor(target, statusColors, colorMap);
}

/**
 * Where a ray from the centre (cx, cy) of a box of half-size (w, h), heading
 * in direction (dx, dy), leaves the box.
 */
export function getIntersection(
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  w: number,
  h: number,
): [number, number] {
  if (Math.abs(dy / dx) < h / w) {
    // Hit vertical edge of box1
    return [cx + (dx > 0 ? w : -w), cy + (dy * w) / Math.abs(dx)];
  } else {
    // Hit horizontal edge of box1
    return [cx + (dx * h) / Math.abs(dy), cy + (dy > 0 ? h : -h)];
  }
}

export function toFixedDecimalPlaces(value: number, decimalPlaces: number) {
  return Number(
    Math.round(parseFloat(value + "e" + decimalPlaces)) + "e-" + decimalPlaces,
  );
}

export function roundToGrid(
  gridWidth: number,
  gridHeight: number,
  nodeWidth: number,
  nodeHeight: number,
  x: number,
  y: number,
): [number, number] {
  let newX = x - nodeWidth / 2;
  let newY = y - nodeHeight / 2;

  newX = Math.round(newX / gridWidth) * gridWidth + nodeWidth / 2;
  newY = Math.round(newY / gridHeight) * gridHeight + nodeHeight / 2;

  return [newX, newY];
}

function getRectHeight({
  showIssueDetails,
  showIssueSprints,
}: {
  showIssueDetails?: boolean;
  showIssueSprints?: boolean;
}) {
  if (showIssueDetails) {
    return showIssueSprints ? 44 : 35;
  }

  return showIssueSprints ? 41 : 35;
}

export function getRectDimensions(appSettings: {
  showIssueDetails?: boolean;
  showIssueSprints?: boolean;
}) {
  return {
    rectWidth: 60,
    rectHeight: getRectHeight(appSettings),
  };
}

export function getGraphDimensions(appSettings: {
  showIssueDetails?: boolean;
  showIssueSprints?: boolean;
}): GraphDimensions {
  const { rectWidth, rectHeight } = getRectDimensions(appSettings);
  const nodeWidth = rectWidth * 1.5;
  const nodeHeight = rectHeight * 2;

  return {
    rectWidth,
    rectHeight,
    nodeWidth,
    nodeHeight,
    arrowSize: nodeHeight / 2.0,
    gridWidth: nodeWidth / 2,
    gridHeight: nodeHeight / 2,
  };
}

/**
 * The iterations' names, shortened when they share a first part, e.g.
 * "Sprint 12, 13" for "Sprint 12" and "Sprint 13".
 */
export function getCombinedIterations(
  iterations: readonly string[] | undefined | null,
) {
  if (!iterations || iterations.length === 0) {
    return "";
  }

  const parts = iterations.map((name) => name.match(/^(.*\S)\s+(\S+)$/));
  const prefix = parts[0]?.[1];

  if (prefix === undefined || parts.some((part) => part?.[1] !== prefix)) {
    return iterations.join(", ");
  }

  return `${prefix} ${parts.map((part) => part![2]).join(", ")}`;
}

const edgeLine = d3Line<Point>()
  .curve(curveCatmullRom)
  .x((d) => d.x)
  .y((d) => d.y);

/**
 * Where an edge arriving at `target` from `from` should end, leaving room for
 * the arrow head between the line and the node.
 */
export function getArrowTip(from: Point, target: Point, dims: GraphDimensions) {
  const { rectWidth, rectHeight, arrowSize } = dims;

  return getIntersection(
    from.x - target.x,
    from.y - target.y,
    target.x,
    target.y,
    (rectWidth + arrowSize / 3) / 2,
    (rectHeight + arrowSize / 3) / 2,
  );
}

export interface EdgeGeometry {
  d: string;
  gradient: { x1: number; y1: number; x2: number; y2: number };
  arrowTransform: string;
  tip: [number, number];
}

/**
 * Everything needed to draw an edge: the path, the gradient vector and the
 * arrow head placement. `points` runs from the source centre to the target
 * centre, and may bend through intermediate points.
 */
export function getEdgeGeometry(
  points: Point[],
  dims: GraphDimensions,
): EdgeGeometry {
  const source = points[0];
  const target = points[points.length - 1];
  const prev = points[points.length - 2];

  // The line stops short of the target, at the arrow tip.
  const [tipX, tipY] = getArrowTip(prev, target, dims);
  const d = edgeLine([...points.slice(0, -1), { x: tipX, y: tipY }]) || "";

  // The gradient runs from the source centre to where a straight
  // source-target line would hit the target.
  const [gx, gy] = getArrowTip(source, target, dims);

  // The arrow follows the angle of the last line segment.
  const rdx = prev.x - target.x;
  const rdy = prev.y - target.y;
  const angle = (Math.atan2(-rdy, -rdx) * 180) / Math.PI + 90;

  return {
    d,
    gradient: { x1: source.x, y1: source.y, x2: gx, y2: gy },
    arrowTransform: `translate(${tipX}, ${tipY}) rotate(${angle})`,
    tip: [tipX, tipY],
  };
}

/** Angle in degrees for an arrow pointing from `from` to `to`. */
export function getArrowAngle(from: Point, to: Point) {
  const rdx = from.x - to.x;
  const rdy = from.y - to.y;
  return (Math.atan2(-rdy, -rdx) * 180) / Math.PI + 90;
}

/**
 * Where a line from the centre of the node at (fromX, fromY) towards (toX, toY)
 * crosses the node's rectangle.
 */
export function getNodeBoundaryIntersection(
  {
    fromX,
    fromY,
    toX,
    toY,
  }: { fromX: number; fromY: number; toX: number; toY: number },
  dims: Pick<GraphDimensions, "rectWidth" | "rectHeight">,
) {
  return getIntersection(
    toX - fromX,
    toY - fromY,
    fromX,
    fromY,
    dims.rectWidth / 2,
    dims.rectHeight / 2,
  );
}
