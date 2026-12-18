import { interpolateRainbow } from "d3";
import { dagStratify, decrossOpt, sugiyama, type DagNode } from "d3-dag";

import { getGraphDimensions, roundToGrid } from "./geometry";
import type {
  AppSettings,
  CoordinateOverrides,
  GraphData,
  GraphDimensions,
  GraphNodeData,
  Point,
} from "./types";

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  data: GraphNodeData;
}

export interface LayoutLink {
  sourceId: string;
  targetId: string;
  points: Point[];
}

export interface GraphLayout {
  /** In the order they should be drawn. */
  nodes: LayoutNode[];
  nodesById: Map<string, LayoutNode>;
  links: LayoutLink[];
  width: number;
  height: number;
  dims: GraphDimensions;
  colorMap: Map<string, string>;
  /** Opacity for nodes that sit exactly on top of each other. */
  overlapOpacities: Record<string, number>;
}

// FIXME: Improve check for smaller graphs. See
// https://github.com/erikbrinkman/d3-dag/blob/949a079457f6295d2834b750b898c1e0b412b6f8/src/sugiyama/decross/opt.ts#L70-L90
const maxGraphSizeToDecross = 20;

export function snapPoint(
  { x, y }: Point,
  dims: GraphDimensions,
  snapToGrid: boolean,
): Point {
  if (!snapToGrid) {
    return { x, y };
  }

  const [sx, sy] = roundToGrid(
    dims.gridWidth,
    dims.gridHeight,
    dims.nodeWidth,
    dims.nodeHeight,
    x,
    y,
  );

  return { x: sx, y: sy };
}

function getOverlapOpacities(nodes: LayoutNode[]) {
  const idsByCoordinate = new Map<string, string[]>();

  nodes.forEach(({ id, x, y }) => {
    const key = `${x},${y}`;
    const ids = idsByCoordinate.get(key) || [];
    ids.push(id);
    idsByCoordinate.set(key, ids);
  });

  const opacities: Record<string, number> = {};

  idsByCoordinate.forEach((ids) => {
    if (ids.length > 1) {
      ids.forEach((id) => {
        opacities[id] = 1 / ids.length;
      });
    }
  });

  return opacities;
}

/**
 * Lays the graph out with d3-dag's Sugiyama layout, then applies any
 * user-chosen positions. This is pure: it doesn't touch `graphData`.
 */
export function computeLayout(
  graphData: GraphData,
  appSettings: Pick<
    AppSettings,
    "snapToGrid" | "showIssueDetails" | "showIssueSprints"
  >,
  overrides: CoordinateOverrides = {},
): GraphLayout {
  const dims = getGraphDimensions(appSettings);

  if (!graphData.length) {
    return {
      nodes: [],
      nodesById: new Map(),
      links: [],
      width: 0,
      height: 0,
      dims,
      colorMap: new Map(),
      overlapOpacities: {},
    };
  }

  // d3-dag stores what it's given on each node, so hand it copies.
  const dag = dagStratify()(
    graphData.map((node) => ({ ...node, parentIds: [...node.parentIds] })),
  );

  const base = sugiyama().nodeSize(
    // Set node size instead of constraining to fit.
    (node?: DagNode<GraphNodeData, undefined>): [number, number] =>
      node === undefined ? [0, 0] : [dims.nodeWidth, dims.nodeHeight],
  );
  // Minimise the number of crossings where that's affordable.
  const layout =
    graphData.length < maxGraphSizeToDecross
      ? base.decross(decrossOpt())
      : base;

  const { width, height } = layout(dag);

  const dagNodes = dag.descendants();
  const steps = dag.size();
  const colorMap = new Map<string, string>();
  dagNodes.forEach((node, i) => {
    colorMap.set(node.data.id, interpolateRainbow(i / steps));
  });

  const hasOverrides = Object.keys(overrides).length > 0;

  const nodes: LayoutNode[] = dagNodes.map((node) => {
    const id = node.data.id;
    const position = overrides[id]
      ? snapPoint(overrides[id], dims, appSettings.snapToGrid)
      : { x: node.x as number, y: node.y as number };

    return { id, ...position, data: node.data as GraphNodeData };
  });

  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  const links: LayoutLink[] = dag.links().map((link) => {
    const sourceId = link.source.data.id;
    const targetId = link.target.data.id;

    // Once any node has been placed by hand, the layout's bend points no
    // longer make sense, so every edge becomes a straight line.
    const points = hasOverrides
      ? [nodesById.get(sourceId)!, nodesById.get(targetId)!].map(
          ({ x, y }) => ({ x, y }),
        )
      : link.points.map(({ x, y }) => ({ x, y }));

    return { sourceId, targetId, points };
  });

  return {
    nodes,
    nodesById,
    links,
    width,
    height,
    dims,
    colorMap,
    overlapOpacities: getOverlapOpacities(nodes),
  };
}

export interface DragOffset {
  ids: ReadonlySet<string>;
  dx: number;
  dy: number;
}

/**
 * Moves the dragged nodes by the drag offset. Edges touching a dragged node
 * become straight lines. Cheap, so it can run on every pointer move without
 * re-running the layout.
 */
export function applyDragOffset(
  layout: GraphLayout,
  drag: DragOffset | null,
): GraphLayout {
  if (!drag || drag.ids.size === 0) {
    return layout;
  }

  const { ids, dx, dy } = drag;

  const nodes = layout.nodes.map((node) =>
    ids.has(node.id) ? { ...node, x: node.x + dx, y: node.y + dy } : node,
  );
  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  const links = layout.links.map((link) => {
    if (!ids.has(link.sourceId) && !ids.has(link.targetId)) {
      return link;
    }

    const source = nodesById.get(link.sourceId)!;
    const target = nodesById.get(link.targetId)!;

    return {
      ...link,
      points: [
        { x: source.x, y: source.y },
        { x: target.x, y: target.y },
      ],
    };
  });

  return { ...layout, nodes, nodesById, links };
}
