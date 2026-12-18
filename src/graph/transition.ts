/**
 * Timings for the animated switch from one root issue's graph (e.g. an epic's) to another's.
 *
 * The old graph unwinds from the bottom up: the deepest issues go first, and
 * each edge retracts to its source as its target goes. Then the new graph
 * builds from the top down: each layer pops in, and each edge draws itself
 * from its source to its target, its arrowhead landing as the target appears.
 */

import { getEdgeKey } from "./GraphEdge";

export interface TransitionLink {
  sourceId: string;
  targetId: string;
}

export interface Timing {
  delay: number;
  duration: number;
}

export interface GraphTransitionPlan {
  nodes: Map<string, Timing>;
  edges: Map<string, Timing>;
  arrows: Map<string, Timing>;
  /** When the last animation ends, from the start of the transition. */
  endMs: number;
}

// Exit, in ms.
const EXIT_MS = 300;
const EXIT_NODE_MS = 150;
const EXIT_STEP_MAX = 80;
const EXIT_ARROW_MS = 100;

// Enter, in ms.
const ENTER_MS = 500;
const ENTER_NODE_MS = 220;
const ENTER_STEP_MAX = 120;
const ENTER_EDGE_MIN_MS = 120;
const ENTER_ARROW_MS = 160;

/**
 * Each issue's depth: the length of the longest chain of blockers above it.
 * Issues with no blockers are at depth 0.
 */
export function getNodeDepths(
  nodeIds: readonly string[],
  links: readonly TransitionLink[],
) {
  const sourcesByTarget = new Map<string, string[]>();

  links.forEach(({ sourceId, targetId }) => {
    const sources = sourcesByTarget.get(targetId) || [];
    sources.push(sourceId);
    sourcesByTarget.set(targetId, sources);
  });

  const depths = new Map<string, number>();
  const visiting = new Set<string>();

  function getDepth(id: string): number {
    const known = depths.get(id);
    if (known !== undefined) return known;

    // A cycle shouldn't get this far, but mustn't hang if it does.
    if (visiting.has(id)) return 0;
    visiting.add(id);

    const sources = sourcesByTarget.get(id) || [];
    const depth = sources.length
      ? Math.max(...sources.map((sourceId) => getDepth(sourceId) + 1))
      : 0;

    visiting.delete(id);
    depths.set(id, depth);
    return depth;
  }

  nodeIds.forEach(getDepth);

  return depths;
}

function getMaxDepth(depths: Map<string, number>) {
  return Math.max(0, ...depths.values());
}

/** The old graph's exit, deepest issues first. */
export function planExit(
  nodeIds: readonly string[],
  links: readonly TransitionLink[],
): GraphTransitionPlan {
  const depths = getNodeDepths(nodeIds, links);
  const maxDepth = getMaxDepth(depths);
  const step = maxDepth
    ? Math.min(EXIT_STEP_MAX, (EXIT_MS - EXIT_NODE_MS) / maxDepth)
    : 0;

  const nodeDelay = (id: string) => (maxDepth - (depths.get(id) ?? 0)) * step;

  const plan: GraphTransitionPlan = {
    nodes: new Map(),
    edges: new Map(),
    arrows: new Map(),
    endMs: 0,
  };

  nodeIds.forEach((id) => {
    const timing = { delay: nodeDelay(id), duration: EXIT_NODE_MS };
    plan.nodes.set(id, timing);
    plan.endMs = Math.max(plan.endMs, timing.delay + timing.duration);
  });

  links.forEach(({ sourceId, targetId }) => {
    const key = getEdgeKey(sourceId, targetId);
    // Retract as the target goes, reaching the source as it goes too.
    const start = nodeDelay(targetId);
    const end = Math.max(nodeDelay(sourceId), start) + EXIT_NODE_MS / 2;

    plan.edges.set(key, { delay: start, duration: end - start });
    plan.arrows.set(key, { delay: start, duration: EXIT_ARROW_MS });
    plan.endMs = Math.max(plan.endMs, end);
  });

  return plan;
}

/** The new graph's entrance, top layer first, starting at `startMs`. */
export function planEnter(
  nodeIds: readonly string[],
  links: readonly TransitionLink[],
  startMs = 0,
): GraphTransitionPlan {
  const depths = getNodeDepths(nodeIds, links);
  const maxDepth = getMaxDepth(depths);
  const step = maxDepth
    ? Math.min(ENTER_STEP_MAX, (ENTER_MS - ENTER_NODE_MS) / maxDepth)
    : 0;

  const nodeDelay = (id: string) => startMs + (depths.get(id) ?? 0) * step;

  const plan: GraphTransitionPlan = {
    nodes: new Map(),
    edges: new Map(),
    arrows: new Map(),
    endMs: startMs,
  };

  nodeIds.forEach((id) => {
    const timing = { delay: nodeDelay(id), duration: ENTER_NODE_MS };
    plan.nodes.set(id, timing);
    plan.endMs = Math.max(plan.endMs, timing.delay + timing.duration);
  });

  links.forEach(({ sourceId, targetId }) => {
    const key = getEdgeKey(sourceId, targetId);
    // Leave once the source is half in; arrive once the target is.
    const start = nodeDelay(sourceId) + ENTER_NODE_MS / 2;
    const arrive = nodeDelay(targetId) + ENTER_NODE_MS / 2;
    const duration = Math.max(arrive - start, ENTER_EDGE_MIN_MS);
    const arrowDelay = start + duration - ENTER_ARROW_MS / 2;

    plan.edges.set(key, { delay: start, duration });
    plan.arrows.set(key, { delay: arrowDelay, duration: ENTER_ARROW_MS });
    plan.endMs = Math.max(
      plan.endMs,
      start + duration,
      arrowDelay + ENTER_ARROW_MS,
    );
  });

  return plan;
}

/** CSS custom properties that the transition keyframes read. */
export function getTimingStyle(
  timing: Timing | undefined,
): React.CSSProperties | undefined {
  if (!timing) return undefined;

  return {
    "--zdg-delay": `${Math.round(timing.delay)}ms`,
    "--zdg-duration": `${Math.round(timing.duration)}ms`,
  } as React.CSSProperties;
}
