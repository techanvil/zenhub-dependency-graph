import type { GraphData, GraphNodeData } from "../../graph/types";
import { addExternalIssues } from "../../data/external-issues";
import type { GraphDataOptions, GraphScope } from "../types";
import { getProject, type ProjectDetails } from "./api";
import { executeQuery } from "./client";
import type {
  GetGitHubRootIssueQuery,
  GitHubIssueFragment,
} from "./gql/graphql";
import { githubMeta, NO_STATUS } from "./meta";
import {
  getIssuesByIdQueryDocument,
  getRootIssueQueryDocument,
} from "./queries";
import { getDisplayId, parseIssueRef, type IssueRef } from "./scope";

// `nodes` takes up to 100 ids. Fewer, so each response stays small.
const ISSUES_PER_REQUEST = 50;

/** The variables that ask for the project's fields' values. */
export function getFieldVariables(project: ProjectDetails) {
  // A name must be given even when the field isn't asked for.
  return {
    statusField: project.statusField?.name ?? "",
    withStatus: !!project.statusField,
    iterationField: project.iterationField?.name ?? "",
    withIteration: !!project.iterationField,
    estimateField: project.estimateFieldName ?? "",
    withEstimate: !!project.estimateFieldName,
  };
}

/** An issue with its dependencies' ids, for `addExternalIssues`. */
function toRelatedIssue(issue: GitHubIssueFragment) {
  return {
    id: issue.id,
    blockingIds: (issue.blockedBy.nodes ?? []).flatMap((node) =>
      node ? [node.id] : [],
    ),
    blockedIds: (issue.blocking.nodes ?? []).flatMap((node) =>
      node ? [node.id] : [],
    ),
    issue,
  };
}

function getIssueRef(issue: GitHubIssueFragment): IssueRef {
  return {
    owner: issue.repository.owner.login,
    repo: issue.repository.name,
    number: issue.number,
  };
}

/**
 * The graph node for the issue. Its id is the issue's GitHub node id, which
 * stays the same if the issue is moved, so saved positions still apply.
 */
export function toGraphNode(
  issue: GitHubIssueFragment,
  {
    projectId,
    rootRef,
    iteration,
    blockingIds,
    isExternal,
  }: {
    projectId: string;
    rootRef: IssueRef;
    /** The iteration chosen. */
    iteration: string;
    blockingIds: readonly string[];
    isExternal: boolean;
  },
): GraphNodeData {
  const item = issue.projectItems?.nodes?.find(
    (item) => item?.project.id === projectId,
  );
  const status =
    item?.status && "name" in item.status ? item.status.name : null;
  const iterationTitle =
    item?.iteration && "title" in item.iteration ? item.iteration.title : null;
  const estimate =
    item?.estimate && "number" in item.estimate ? item.estimate.number : null;
  const isClosed = issue.state === "CLOSED";

  return {
    id: issue.id,
    displayId: getDisplayId(getIssueRef(issue), rootRef),
    title: issue.title,
    body: issue.body || undefined,
    htmlUrl: issue.url,
    isExternal: isExternal || undefined,
    assignees: (issue.assignees.nodes ?? []).flatMap((node) =>
      node ? [node.login] : [],
    ),
    parentIds: blockingIds,
    status: isClosed ? githubMeta.closedStatus : (status ?? NO_STATUS),
    isClosed,
    estimate: estimate ?? undefined,
    iterations: iterationTitle ? [iterationTitle] : [],
    isInChosenIteration: !!iteration && iterationTitle === iteration,
  };
}

/** Issues in a consistent order, so the graph is laid out the same way. */
function compareIssues(a: GitHubIssueFragment, b: GitHubIssueFragment) {
  const aRepo = `${a.repository.owner.login}/${a.repository.name}`;
  const bRepo = `${b.repository.owner.login}/${b.repository.name}`;

  return aRepo === bRepo ? a.number - b.number : aRepo.localeCompare(bRepo);
}

async function getSubIssues(
  rootRef: IssueRef,
  fieldVariables: ReturnType<typeof getFieldVariables>,
  signal: AbortSignal,
) {
  const subIssues: GitHubIssueFragment[] = [];
  let after: string | null = null;

  do {
    const data: GetGitHubRootIssueQuery = await executeQuery(
      getRootIssueQueryDocument,
      {
        owner: rootRef.owner,
        repo: rootRef.repo,
        number: rootRef.number,
        after,
        ...fieldVariables,
      },
      signal,
    );
    const rootIssue = data.repository?.issue;

    if (!rootIssue) {
      throw new Error(`No GitHub issue: ${rootRef.repo}#${rootRef.number}`);
    }

    subIssues.push(
      ...(rootIssue.subIssues.nodes ?? []).flatMap((node) =>
        node ? [node] : [],
      ),
    );

    const { hasNextPage, endCursor } = rootIssue.subIssues.pageInfo;
    after = hasNextPage ? (endCursor ?? null) : null;
  } while (after);

  return subIssues;
}

export async function getGraphData(
  { container, root, iteration }: GraphScope,
  { includeBlockedExternalIssues }: GraphDataOptions,
  signal: AbortSignal,
): Promise<GraphData> {
  const rootRef = parseIssueRef(root);

  if (!rootRef) {
    throw new Error(`Not a GitHub issue: ${root}`);
  }

  const project = await getProject(container, signal);
  const fieldVariables = getFieldVariables(project);
  const subIssues = await getSubIssues(rootRef, fieldVariables, signal);

  async function fetchIssues(ids: readonly string[]) {
    const chunks: string[][] = [];

    for (let i = 0; i < ids.length; i += ISSUES_PER_REQUEST) {
      chunks.push(ids.slice(i, i + ISSUES_PER_REQUEST));
    }

    const results = await Promise.all(
      chunks.map((chunk) =>
        executeQuery(
          getIssuesByIdQueryDocument,
          { ids: chunk, ...fieldVariables },
          signal,
          // Ids GitHub can't find (e.g. deleted issues) are given as null.
          { allowPartialData: true },
        ),
      ),
    );

    const issues = results
      .flatMap(({ nodes }) => nodes)
      .flatMap((node) => (node && "number" in node ? [node] : []))
      .sort(compareIssues);

    // Ids that aren't issues (or can't be seen) aren't asked for again.
    return issues.map(toRelatedIssue);
  }

  const linkedIssues = await addExternalIssues(
    subIssues.map(toRelatedIssue),
    fetchIssues,
    { includeBlocked: includeBlockedExternalIssues },
  );

  // Blocking issues that couldn't be fetched, e.g. in repositories the token
  // can't read, are left out, as the layout needs every parent in the graph.
  const ids = new Set(linkedIssues.map(({ issue: { id } }) => id));

  return linkedIssues.map(({ issue: { issue, blockingIds }, isExternal }) =>
    toGraphNode(issue, {
      projectId: project.id,
      rootRef,
      iteration,
      blockingIds: blockingIds.filter((id) => ids.has(id)),
      isExternal,
    }),
  );
}
