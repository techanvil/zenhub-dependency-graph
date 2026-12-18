import { addDependency, removeDependency } from "../graph/graph-edits";

type GraphNode = {
  readonly id: string;
  readonly parentIds?: readonly string[];
};

/** Applies dependency edits to the service; see `DependencyWriter`. */
export interface NodeDependencyWriter<T> {
  addDependency(blocking: T, blocked: T): Promise<void>;
  removeDependency(blocking: T, blocked: T): Promise<void>;
}

type Graph = readonly GraphNode[];

type Edge = { sourceId: string; targetId: string };

export type DependencyOp =
  | { kind: "create"; edge: Edge }
  | { kind: "delete"; edge: Edge }
  | {
      kind: "retarget";
      sourceId: string;
      oldTargetId: string;
      newTargetId: string;
    };

function edgeKey(e: Edge) {
  return `${e.sourceId}->${e.targetId}`;
}

function getEdges(graphData: Graph): Edge[] {
  const edges: Edge[] = [];
  graphData.forEach((node) => {
    (node.parentIds || []).forEach((sourceId) => {
      edges.push({ sourceId, targetId: node.id });
    });
  });
  return edges;
}

function buildNodeMap<T extends GraphNode>(...graphs: (readonly T[])[]) {
  const map = new Map<string, T>();
  // Earlier graphs take precedence.
  [...graphs].reverse().forEach((graph) => {
    graph.forEach((n) => map.set(n.id, n));
  });
  return map;
}

export function computePendingDependencyOps(
  baseline: Graph | undefined,
  current: Graph | undefined,
): { ops: DependencyOp[]; creates: Edge[]; deletes: Edge[] } {
  if (!baseline?.length || !current?.length) {
    return { ops: [], creates: [], deletes: [] };
  }

  const baselineEdges = getEdges(baseline);
  const currentEdges = getEdges(current);

  const baselineSet = new Set(baselineEdges.map(edgeKey));
  const currentSet = new Set(currentEdges.map(edgeKey));

  const creates = currentEdges.filter((e) => !baselineSet.has(edgeKey(e)));
  const deletes = baselineEdges.filter((e) => !currentSet.has(edgeKey(e)));

  const createsBySource = new Map<string, Edge[]>();
  const deletesBySource = new Map<string, Edge[]>();

  creates.forEach((e) => {
    const list = createsBySource.get(e.sourceId) || [];
    list.push(e);
    createsBySource.set(e.sourceId, list);
  });
  deletes.forEach((e) => {
    const list = deletesBySource.get(e.sourceId) || [];
    list.push(e);
    deletesBySource.set(e.sourceId, list);
  });

  const retargets: DependencyOp[] = [];
  const usedCreateKeys = new Set<string>();
  const usedDeleteKeys = new Set<string>();

  // Pair retargets: for a given source, exactly one delete and one create.
  Array.from(
    new Set([
      ...Array.from(createsBySource.keys()),
      ...Array.from(deletesBySource.keys()),
    ]),
  ).forEach((sourceId) => {
    const cs = createsBySource.get(sourceId) || [];
    const ds = deletesBySource.get(sourceId) || [];
    if (cs.length === 1 && ds.length === 1) {
      const c = cs[0];
      const d = ds[0];
      retargets.push({
        kind: "retarget",
        sourceId,
        oldTargetId: d.targetId,
        newTargetId: c.targetId,
      });
      usedCreateKeys.add(edgeKey(c));
      usedDeleteKeys.add(edgeKey(d));
    }
  });

  const remainingCreates: DependencyOp[] = creates
    .filter((e) => !usedCreateKeys.has(edgeKey(e)))
    .map((edge) => ({ kind: "create", edge }));
  const remainingDeletes: DependencyOp[] = deletes
    .filter((e) => !usedDeleteKeys.has(edgeKey(e)))
    .map((edge) => ({ kind: "delete", edge }));

  // Apply order: retargets first (internally create-then-delete), then creates, then deletes.
  const ops = [...retargets, ...remainingCreates, ...remainingDeletes];

  return { ops, creates, deletes };
}

/** The baseline with the op, now applied to the service, made to it. */
export function applyEdgeToBaseline<T extends GraphNode>(
  baseline: readonly T[],
  op: DependencyOp,
): readonly T[] {
  if (op.kind === "create") {
    return addDependency(baseline, op.edge.sourceId, op.edge.targetId);
  }

  if (op.kind === "delete") {
    return removeDependency(baseline, op.edge.sourceId, op.edge.targetId);
  }

  return addDependency(
    removeDependency(baseline, op.sourceId, op.oldTargetId),
    op.sourceId,
    op.newTargetId,
  );
}

/**
 * Applies the ops to the service in turn, stopping at the first that fails.
 * A retarget adds the new dependency before removing the old one, and if the
 * removal fails, tries to remove the new one again, so the service is left
 * as it was.
 */
export async function applyPendingDependencyOps<T extends GraphNode>({
  baseline,
  current,
  ops,
  writer,
}: {
  baseline: readonly T[];
  current: readonly T[];
  ops: DependencyOp[];
  writer: NodeDependencyWriter<T>;
}): Promise<{
  nextBaseline: readonly T[];
  appliedCount: number;
  totalCount: number;
}> {
  // An issue whose dependency is removed may only be in the baseline.
  const nodeMap = buildNodeMap(current, baseline);
  const getNode = (id: string) => {
    const node = nodeMap.get(id);
    if (!node) {
      throw new Error(`Issue ${id} isn't in the graph`);
    }
    return node;
  };

  let nextBaseline = baseline;
  let appliedCount = 0;

  for (const op of ops) {
    try {
      if (op.kind === "create") {
        await writer.addDependency(
          getNode(op.edge.sourceId),
          getNode(op.edge.targetId),
        );
      } else if (op.kind === "delete") {
        await writer.removeDependency(
          getNode(op.edge.sourceId),
          getNode(op.edge.targetId),
        );
      } else {
        const blocking = getNode(op.sourceId);
        const oldBlocked = getNode(op.oldTargetId);
        const newBlocked = getNode(op.newTargetId);

        let createdNew = false;
        try {
          await writer.addDependency(blocking, newBlocked);
          createdNew = true;

          await writer.removeDependency(blocking, oldBlocked);
        } catch (err) {
          // Best-effort server compensation to avoid server/UI divergence.
          if (createdNew) {
            try {
              await writer.removeDependency(blocking, newBlocked);
            } catch {
              // ignore compensation failures; surface original error
            }
          }
          throw err;
        }
      }

      nextBaseline = applyEdgeToBaseline(nextBaseline, op);
      appliedCount += 1;
    } catch (err: any) {
      const wrapped = Object.assign(
        new Error(err?.message || "Failed to apply dependency changes"),
        {
          nextBaseline,
          appliedCount,
          failedOp: op,
          totalCount: ops.length,
          cause: err,
        },
      );
      throw wrapped;
    }
  }

  return { nextBaseline, appliedCount, totalCount: ops.length };
}
