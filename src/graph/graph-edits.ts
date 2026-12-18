/**
 * Pure edits to graph data. Each returns new data, replacing only the node it
 * changes and keeping the others by reference, or the same data when there's
 * nothing to change.
 */

type EditableNode = {
  readonly id: string;
  readonly parentIds?: readonly string[];
};

function setParentIds<T extends EditableNode>(
  graphData: readonly T[],
  nodeId: string,
  update: (parentIds: readonly string[]) => readonly string[],
): readonly T[] {
  const index = graphData.findIndex(({ id }) => id === nodeId);
  if (index === -1) return graphData;

  const node = graphData[index];
  const parentIds = node.parentIds ?? [];
  const nextParentIds = update(parentIds);
  if (nextParentIds === parentIds) return graphData;

  const next = [...graphData];
  next[index] = { ...node, parentIds: nextParentIds };
  return next;
}

/** Makes the source block the target. */
export function addDependency<T extends EditableNode>(
  graphData: readonly T[],
  sourceId: string,
  targetId: string,
): readonly T[] {
  return setParentIds(graphData, targetId, (parentIds) =>
    parentIds.includes(sourceId) ? parentIds : [...parentIds, sourceId],
  );
}

/** Stops the source blocking the target. */
export function removeDependency<T extends EditableNode>(
  graphData: readonly T[],
  sourceId: string,
  targetId: string,
): readonly T[] {
  return setParentIds(graphData, targetId, (parentIds) =>
    parentIds.includes(sourceId)
      ? parentIds.filter((id) => id !== sourceId)
      : parentIds,
  );
}
