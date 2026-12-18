import type { GraphNodeData } from "../../graph/types";
import type { ContainerStatus, DependencyWriter } from "../types";
import { executeMutation, executeQuery } from "./client";
import {
  createBlockageMutationDocument,
  deleteIssueDependencyMutationDocument,
  getAllEpicsBySearchQueryDocument,
  getAllOrganizationsQueryDocument,
  getRepoAndPipelinesQueryDocument,
  getSimpleIssueByNumberQueryDocument,
  getWorkspaceQueryDocument,
} from "./queries";

/** What Zenhub needs to write to an issue; a `GraphNodeData` ref. */
export interface ZenhubIssueRef {
  zenhubIssueId: string;
  repositoryGhId: number;
  issueNumber: number;
}

function getRef(node: GraphNodeData): ZenhubIssueRef {
  const ref = node.ref as ZenhubIssueRef | undefined;

  if (!ref?.zenhubIssueId || !ref.repositoryGhId || !ref.issueNumber) {
    throw new Error(`Missing Zenhub ids for issue ${node.displayId}`);
  }

  return ref;
}

export async function createBlockage(
  {
    blockingZenhubIssueId,
    blockedZenhubIssueId,
  }: { blockingZenhubIssueId: string; blockedZenhubIssueId: string },
  signal: AbortSignal = new AbortController().signal,
) {
  const result = await executeMutation(
    createBlockageMutationDocument,
    {
      blockingId: blockingZenhubIssueId,
      blockedId: blockedZenhubIssueId,
    },
    signal,
  );

  if (result.error) {
    throw result.error;
  }

  return result.data;
}

export async function deleteIssueDependency(
  {
    repositoryGhId,
    blockingIssueNumber,
    blockedIssueNumber,
  }: {
    repositoryGhId: number;
    blockingIssueNumber: number;
    blockedIssueNumber: number;
  },
  signal: AbortSignal = new AbortController().signal,
) {
  const result = await executeMutation(
    deleteIssueDependencyMutationDocument,
    {
      repositoryGhId,
      blockingIssueNumber,
      blockedIssueNumber,
    },
    signal,
  );

  if (result.error) {
    throw result.error;
  }

  return result.data;
}

export const zenhubDependencyWriter: DependencyWriter = {
  async addDependency(blocking, blocked, signal) {
    await createBlockage(
      {
        blockingZenhubIssueId: getRef(blocking).zenhubIssueId,
        blockedZenhubIssueId: getRef(blocked).zenhubIssueId,
      },
      signal,
    );
  },

  async removeDependency(blocking, blocked, signal) {
    const blockingRef = getRef(blocking);

    await deleteIssueDependency(
      {
        repositoryGhId: blockingRef.repositoryGhId,
        blockingIssueNumber: blockingRef.issueNumber,
        blockedIssueNumber: getRef(blocked).issueNumber,
      },
      signal,
    );
  },
};

export async function getAllOrganizations(signal: AbortSignal) {
  const result = await executeQuery(
    getAllOrganizationsQueryDocument,
    {},
    signal,
  );

  if (!result.data?.viewer?.zenhubOrganizations?.nodes) {
    console.warn("No organizations", { result });
    return [];
  }

  const {
    viewer: {
      zenhubOrganizations: { nodes: organizations },
    },
  } = result.data;

  return organizations.map((organization) => ({
    id: organization.id,
    name: organization.name,
    workspaces: organization.workspaces.nodes.map(({ id, name }) => ({
      id,
      name,
    })),
  }));
}

export async function getWorkspaces(
  workspaceName: string,
  signal: AbortSignal,
) {
  const result = await executeQuery(
    getWorkspaceQueryDocument,
    { workspaceName },
    signal,
  );

  if (!result.data?.viewer?.searchWorkspaces?.nodes) {
    console.warn("No workspaces", { result });
    return [];
  }

  const {
    viewer: {
      searchWorkspaces: { nodes: workspaces },
    },
  } = result.data;

  return workspaces.map(
    ({
      id,
      name,
      zenhubOrganization: {
        id: zenhubOrganizationId,
        name: zenhubOrganizationName,
      },
      sprints,
      activeSprint,
    }) => ({
      id,
      name,
      zenhubOrganizationId,
      zenhubOrganizationName,
      sprints: sprints.nodes,
      activeSprint,
    }),
  );
}

export type Workspace = Awaited<ReturnType<typeof getWorkspaces>>[number];

/** The workspace's id, from its name, taking the first that matches. */
async function getWorkspaceId(workspaceName: string, signal: AbortSignal) {
  const workspaceResult = await executeQuery(
    getWorkspaceQueryDocument,
    {
      workspaceName,
    },
    signal,
  );

  const workspaces = workspaceResult.data?.viewer?.searchWorkspaces?.nodes;

  if (!workspaces?.length) {
    console.warn("No workspaces", { workspaceResult });
    return null;
  }

  return workspaces[0].id;
}

/** The workspace's id, default repository and pipelines, from its name. */
export async function getWorkspaceDetails(
  workspaceName: string,
  signal: AbortSignal,
) {
  const workspaceId = await getWorkspaceId(workspaceName, signal);

  if (!workspaceId) {
    return null;
  }

  const repoAndPipelinesResult = await executeQuery(
    getRepoAndPipelinesQueryDocument,
    {
      workspaceId,
    },
    signal,
  );

  const workspace = repoAndPipelinesResult.data?.workspace;

  if (!workspace?.defaultRepository) {
    console.warn("No workspace", { repoAndPipelinesResult });
    return null;
  }

  return {
    workspaceId,
    repositoryId: workspace.defaultRepository.id,
    repositoryGhId: workspace.defaultRepository.ghId,
    pipelines: workspace.pipelinesConnection.nodes,
  };
}

export async function getPipelines(
  workspaceName: string,
  signal: AbortSignal,
): Promise<readonly ContainerStatus[]> {
  const details = await getWorkspaceDetails(workspaceName, signal);

  return (details?.pipelines ?? []).map(({ name }) => ({ name }));
}

async function getEpicsPage(
  {
    zenhubOrganizationId,
    workspaceId,
    after,
  }: {
    zenhubOrganizationId: string;
    workspaceId: string;
    after: string | null;
  },
  signal: AbortSignal,
) {
  const result = await executeQuery(
    getAllEpicsBySearchQueryDocument,
    { zenhubOrganizationId, workspaceId, after },
    signal,
  );

  const node = result.data?.node;

  if (!node || !("searchStrategicIssues" in node)) {
    console.warn("No epics", { result });
    return null;
  }

  return node.searchStrategicIssues;
}

export async function getAllEpics(
  workspaceId: string,
  zenhubOrganizationId: string,
  signal: AbortSignal,
) {
  const epics = [];
  let after: string | null = null;

  // Epics are strategic issues belonging to the Zenhub organization, so page
  // through them rather than reading the workspace's own `epics` connection,
  // which omits recently created epics.
  do {
    const strategicIssues = await getEpicsPage(
      { zenhubOrganizationId, workspaceId, after },
      signal,
    );

    if (!strategicIssues) {
      break;
    }

    epics.push(...strategicIssues.nodes.map(({ issue }) => issue));

    const { hasNextPage, endCursor } = strategicIssues.pageInfo;
    after = hasNextPage ? (endCursor ?? null) : null;
  } while (after);

  return epics;
}

// TODO: Check caching/efficiency of this function and how it's used.
export async function getEpicInfo(
  workspaceName: string,
  epicIssueNumber: number,
  signal: AbortSignal,
) {
  const details = await getWorkspaceDetails(workspaceName, signal);

  if (!details) {
    return null;
  }

  const result = await executeQuery(
    getSimpleIssueByNumberQueryDocument,
    {
      repositoryGhId: details.repositoryGhId,
      issueNumber: epicIssueNumber,
    },
    signal,
  );

  if (!result.data?.issueByInfo) {
    console.warn("No issueByInfo", { result });
    return null;
  }

  const {
    issueByInfo: { number, title },
  } = result.data;

  return {
    number,
    title,
  };
}
