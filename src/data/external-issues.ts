/** An issue as a provider fetched it, with its dependencies' ids. */
export interface RelatedIssue {
  readonly id: string;
  readonly blockingIds: readonly string[];
  readonly blockedIds: readonly string[];
}

/**
 * Adds the issues outside the root issue (e.g. the epic) that block its
 * issues, and those that block them in turn, and so on. With
 * `includeBlocked`, those that its issues block are added too. Each is
 * marked as external.
 *
 * `fetchIssues` fetches issues by id, giving null for any it can't. Those
 * aren't asked for again.
 */
export async function addExternalIssues<T extends RelatedIssue>(
  rootIssues: readonly T[],
  fetchIssues: (ids: readonly string[]) => Promise<readonly (T | null)[]>,
  { includeBlocked }: { includeBlocked: boolean },
): Promise<{ issue: T; isExternal: boolean }[]> {
  const issues = rootIssues.map((issue) => ({ issue, isExternal: false }));
  const attemptedIds = new Set(rootIssues.map(({ id }) => id));
  let newIssues: readonly T[] = rootIssues;

  while (newIssues.length) {
    const relatedIds = newIssues.flatMap(({ blockingIds, blockedIds }) =>
      includeBlocked ? [...blockingIds, ...blockedIds] : blockingIds,
    );
    const idsToFetch = [...new Set(relatedIds)].filter(
      (id) => !attemptedIds.has(id),
    );

    if (!idsToFetch.length) {
      break;
    }

    idsToFetch.forEach((id) => attemptedIds.add(id));

    newIssues = (await fetchIssues(idsToFetch)).filter(
      (issue): issue is T => !!issue,
    );
    issues.push(...newIssues.map((issue) => ({ issue, isExternal: true })));
  }

  return issues;
}
