import type { GraphData, GraphNodeData } from "../../graph/types";
import { addExternalIssues } from "../../data/external-issues";
import type { GraphDataOptions, GraphScope } from "../types";
import type { ZenhubIssueRef } from "./api";
import { getWorkspaceDetails } from "./api";
import { executeQuery, getClient } from "./client";
import type { GetEpicChildIssuesQuery } from "./gql/graphql";
import {
  getEpicChildIssuesQueryDocument,
  getIssueByNumberQueryDocument,
} from "./queries";
import { zenhubMeta } from "./meta";

declare global {
  interface Window {
    zdgDebugInfo: any;
  }
}

type Issue = NonNullable<
  GetEpicChildIssuesQuery["issueByInfo"]["githubChildIssues"]
>["nodes"][0];

/**
 * Issues are keyed by number, as the graph is of the workspace's default
 * repository's issues. Saved positions are keyed by these ids, so they must
 * stay the same.
 */
function getIssueId({ number }: { number: number }) {
  return `${number}`;
}

/** An issue with its dependencies' ids, for `addExternalIssues`. */
function toRelatedIssue(issue: Issue) {
  return {
    id: getIssueId(issue),
    blockingIds: issue.blockingIssues.nodes.map(getIssueId),
    blockedIds: issue.blockedIssues.nodes.map(getIssueId),
    issue,
  };
}

export function parseEpicNumber(root: string) {
  const epic = parseInt(root, 10);

  if (!Number.isFinite(epic)) {
    throw new Error(`Not an epic issue number: ${root}`);
  }

  return epic;
}

export async function getGraphData(
  { container: workspaceName, root, iteration: sprintName }: GraphScope,
  { includeBlockedExternalIssues }: GraphDataOptions,
  signal: AbortSignal,
): Promise<GraphData> {
  const epicIssueNumber = parseEpicNumber(root);

  const details = await getWorkspaceDetails(workspaceName, signal);

  if (!details) {
    throw new Error(`No Zenhub workspace: ${workspaceName}`);
  }

  const { workspaceId, repositoryId, repositoryGhId, pipelines } = details;

  const result = await executeQuery(
    getEpicChildIssuesQueryDocument,
    {
      workspaceId,
      repositoryGhId,
      epicIssueNumber,
    },
    signal,
  );

  const childIssues = result.data?.issueByInfo?.githubChildIssues?.nodes;

  if (!childIssues) {
    console.warn("No linkedIssues", { result });
  }

  // FIXME: Find a way to avoid making a query per single issue!
  async function fetchIssues(ids: readonly string[]) {
    // In number order, as they've always been added to the graph, which its
    // layout depends on.
    const issueNumbers = ids
      .map((id) => parseInt(id, 10))
      .sort((a, b) => a - b);

    return Promise.all(
      issueNumbers.map(async (issueNumber) => {
        const result = await executeQuery(
          getIssueByNumberQueryDocument,
          {
            workspaceId,
            repositoryGhId,
            issueNumber,
          },
          signal,
        );

        if (!result.data?.issueByInfo) {
          console.warn("No issueByInfo", { issueNumber });
          return null;
        }

        return toRelatedIssue(result.data.issueByInfo);
      }),
    );
  }

  const linkedIssues = await addExternalIssues(
    (childIssues ?? []).map(toRelatedIssue),
    fetchIssues,
    { includeBlocked: includeBlockedExternalIssues },
  );

  const epicGraphData = linkedIssues
    .map(
      ({
        issue: { id, blockingIds, issue },
        isExternal,
      }): GraphNodeData | null => {
        if (!issue.pipelineIssue?.pipeline) {
          console.warn("No pipeline", { issue });
          return null;
        }

        const {
          id: zenhubIssueId,
          number,
          title,
          body,
          htmlUrl,
          state,
          assignees: { nodes: assignees },
          pipelineIssue: {
            pipeline: { name: pipelineName },
          },
          estimate,
          sprints,
        } = issue;

        const isClosed = state === "CLOSED";
        const ref: ZenhubIssueRef = {
          zenhubIssueId,
          repositoryGhId,
          issueNumber: number,
        };

        return {
          id,
          displayId: `${number}`,
          // Needed for persisting dependency edits via Zenhub GraphQL mutations.
          ref,
          title,
          body: body ?? undefined,
          htmlUrl,
          isExternal: isExternal || undefined,
          assignees: assignees.map(({ login }) => login),
          parentIds: blockingIds,
          status: isClosed ? zenhubMeta.closedStatus : pipelineName,
          isClosed,
          estimate: estimate?.value,
          // Sprint names are nullable in the schema, though always set in practice.
          iterations: sprints.nodes.flatMap(({ name }) => (name ? [name] : [])),
          isInChosenIteration: sprints.nodes.some(
            ({ name }) => name === sprintName,
          ),
        };
      },
    )
    .filter((issue) => !!issue);

  const issueByNumberResult = await getClient().query(
    getIssueByNumberQueryDocument,
    {
      workspaceId,
      repositoryGhId,
      issueNumber: epicIssueNumber,
    },
  );

  const epicIssue = issueByNumberResult.data?.issueByInfo;

  if (!epicIssue) {
    console.warn("No issueByInfo", { issueByNumberResult });
    throw new Error(`No epic issue: ${epicIssueNumber}`);
  }

  console.log("epicIssue", epicIssue);
  console.log("workspace", workspaceId);
  console.log("repository", repositoryId, repositoryGhId);
  console.log("pipelines", pipelines);
  console.log("linkedIssues", linkedIssues);
  console.log("epicGraphData", epicGraphData);

  window.zdgDebugInfo = {
    ...(window.zdgDebugInfo || {}),
    epicIssue,
    workspaceId,
    repositoryId,
    repositoryGhId,
    pipelines,
    linkedIssues,
    epicGraphData,
  };

  return epicGraphData;
}
