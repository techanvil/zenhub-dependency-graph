/**
 * Graph filters. They don't change the graph they're given: each returns the
 * filtered graph, keeping unchanged nodes by reference, and the issues it
 * removed.
 */

type FilterableNode = {
  readonly id: string;
  readonly parentIds: readonly string[];
  readonly pipelineName?: string;
  readonly isNonEpicIssue?: boolean;
};

export type FilterResult<T> = {
  graphData: readonly T[];
  removed: readonly T[];
};

export function edgeKey(sourceId: string, targetId: string) {
  return `${sourceId}->${targetId}`;
}

export function isAncestorOfNode(
  nodeId: string,
  ancestorId: string,
  graphData: readonly FilterableNode[],
): boolean {
  const node = graphData.find(({ id }) => id === nodeId);

  if (!node) {
    return false;
  }

  const { parentIds } = node;

  return !!parentIds?.some((parentId) => {
    if (parentId === ancestorId) {
      return true;
    }

    return isAncestorOfNode(parentId, ancestorId, graphData);
  });
}

/** The node with its parents replaced, or the node itself if they're unchanged. */
function withParentIds<T extends FilterableNode>(
  node: T,
  parentIds: readonly string[],
): T {
  const unchanged =
    parentIds.length === node.parentIds.length &&
    parentIds.every((id, i) => id === node.parentIds[i]);

  return unchanged ? node : { ...node, parentIds };
}

/**
 * Drops dependencies implied by a longer path, except those in `keep`, keyed
 * by `edgeKey`.
 */
export function removeAncestors<T extends FilterableNode>(
  graphData: readonly T[],
  keep?: ReadonlySet<string>,
): readonly T[] {
  return graphData.map((node) => {
    const { parentIds } = node;

    if (!(parentIds && parentIds.length > 1)) {
      return node;
    }

    const ancestorParentIds = new Set<string>();

    parentIds.forEach((parentId) => {
      parentIds.forEach((otherParentId) => {
        if (isAncestorOfNode(parentId, otherParentId, graphData)) {
          ancestorParentIds.add(otherParentId);
        }
      });
    });

    return withParentIds(
      node,
      parentIds.filter(
        (parentId) =>
          !ancestorParentIds.has(parentId) ||
          !!keep?.has(edgeKey(parentId, node.id)),
      ),
    );
  });
}

/** Removes the given issues, and the dependencies on them. */
function removeIssues<T extends FilterableNode>(
  graphData: readonly T[],
  isRemoved: (node: T) => boolean,
): FilterResult<T> {
  const removed = graphData.filter(isRemoved);

  if (!removed.length) {
    return { graphData, removed };
  }

  const removedIds = new Set(removed.map(({ id }) => id));

  return {
    graphData: graphData
      .filter(({ id }) => !removedIds.has(id))
      .map((node) =>
        withParentIds(
          node,
          node.parentIds.filter((parentId) => !removedIds.has(parentId)),
        ),
      ),
    removed,
  };
}

export function removeNonEpicIssues<T extends FilterableNode>(
  graphData: readonly T[],
): FilterResult<T> {
  return removeIssues(graphData, (node) => !!node.isNonEpicIssue);
}

// Remove issues which have no parents and aren't the parent for any issues.
export function removeSelfContainedIssues<T extends FilterableNode>(
  graphData: readonly T[],
): FilterResult<T> {
  const parentIds = new Set(graphData.flatMap((node) => node.parentIds));

  // No dependencies are on these issues, so none need removing.
  const removed = graphData.filter(
    (node) => !node.parentIds.length && !parentIds.has(node.id),
  );

  return {
    graphData: removed.length
      ? graphData.filter((node) => !removed.includes(node))
      : graphData,
    removed,
  };
}

function findNonPipelineParents<T extends FilterableNode>(
  node: T,
  graphData: readonly T[],
  pipelineName: string,
): T[] {
  const nonPipelineParents: T[] = [];

  node.parentIds?.forEach((parentId) => {
    const parent = graphData.find((node) => node.id === parentId);

    if (!parent) {
      return;
    }

    if (parent.pipelineName === pipelineName) {
      nonPipelineParents.push(
        ...findNonPipelineParents(parent, graphData, pipelineName),
      );
    } else {
      nonPipelineParents.push(parent);
    }
  });

  return nonPipelineParents;
}

/**
 * Removes the pipeline's issues, making the issues they blocked depend on
 * those that blocked them instead.
 */
export function removePipelineIssues<T extends FilterableNode>(
  graphData: readonly T[],
  pipelineName: string,
): FilterResult<T> {
  const removed = graphData.filter(
    (node) => node.pipelineName === pipelineName,
  );

  if (!removed.length) {
    return { graphData, removed };
  }

  const removedIds = new Set(removed.map(({ id }) => id));

  return {
    graphData: graphData
      .filter(({ id }) => !removedIds.has(id))
      .map((node) => {
        if (!node.parentIds.some((parentId) => removedIds.has(parentId))) {
          return node;
        }

        // Bridged parents go after the issue's own, in the order the removed
        // issues come in the graph, as they always have.
        const parentIds = node.parentIds.filter(
          (parentId) => !removedIds.has(parentId),
        );

        removed.forEach((removedNode) => {
          if (!node.parentIds.includes(removedNode.id)) {
            return;
          }

          findNonPipelineParents(removedNode, graphData, pipelineName).forEach(
            ({ id }) => {
              if (!parentIds.includes(id)) {
                parentIds.push(id);
              }
            },
          );
        });

        return { ...node, parentIds };
      }),
    removed,
  };
}
