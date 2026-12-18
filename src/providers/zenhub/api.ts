import type { OperationContext } from "@urql/core";

import type { GraphNodeData } from "../../graph/types";
import type { ContainerStatus, DependencyWriter } from "../types";
import { executeMutation, executeQuery } from "./client";
import {
  createBlockageMutationDocument,
  deleteIssueDependencyMutationDocument,
  getAllEpicsBySearchQueryDocument,
  getAllOrganizationsQueryDocument,
  getOrganizationWorkspacesQueryDocument,
  getRecentlyViewedWorkspacesQueryDocument,
  getRepoAndPipelinesQueryDocument,
  getSimpleIssueByNumberQueryDocument,
  getWorkspaceQueryDocument,
  getWorkspaceSprintsQueryDocument,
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

  return organizations.map(({ id, name }) => ({ id, name }));
}

/** A workspace, and the Zenhub organization it belongs to. */
export interface Workspace {
  id: string;
  name: string;
  zenhubOrganizationId: string;
  zenhubOrganizationName: string;
}

async function getOrganizationWorkspacesPage(
  zenhubOrganizationId: string,
  after: string | null,
  signal: AbortSignal,
  context?: Partial<OperationContext>,
) {
  const result = await executeQuery(
    getOrganizationWorkspacesQueryDocument,
    { zenhubOrganizationId, after },
    signal,
    context,
  );

  const node = result.data?.node;

  if (!node || !("workspaces" in node)) {
    console.warn("No workspaces", { result });
    return null;
  }

  return node.workspaces;
}

// How long to wait before asking again for a page that couldn't be had, as
// asking again at once is likely to be refused again if it was for a limit.
const WORKSPACES_PAGE_RETRY_DELAY_MS = 1000;

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timeout = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

/** A page of workspaces, asking again once if it can't be had. */
async function getOrganizationWorkspacesPageWithRetry(
  zenhubOrganizationId: string,
  after: string | null,
  signal: AbortSignal,
) {
  const page = await getOrganizationWorkspacesPage(
    zenhubOrganizationId,
    after,
    signal,
  );

  if (page || signal.aborted) {
    return page;
  }

  await wait(WORKSPACES_PAGE_RETRY_DELAY_MS, signal);

  if (signal.aborted) {
    return null;
  }

  // From the network, as graphcache may have cached the failure (a field
  // that was null for an error) and would give it again.
  return getOrganizationWorkspacesPage(zenhubOrganizationId, after, signal, {
    requestPolicy: "network-only",
  });
}

/** A workspace of an organization's, and whether it seems to be in use. */
export interface OrganizationWorkspace extends Workspace {
  /** Whether it has sprints, releases, projects or related workspaces. */
  isActive: boolean;
}

/**
 * An organization's workspaces, a page at a time.
 *
 * A page that can't be had stops the listing, as the next page is asked for
 * from where it ends, so `isComplete` says whether all of them were had.
 */
export async function getOrganizationWorkspaces(
  {
    id: zenhubOrganizationId,
    name: zenhubOrganizationName,
  }: { id: string; name: string },
  signal: AbortSignal,
): Promise<{ workspaces: OrganizationWorkspace[]; isComplete: boolean }> {
  const workspaces: OrganizationWorkspace[] = [];
  let after: string | null = null;

  do {
    const page = await getOrganizationWorkspacesPageWithRetry(
      zenhubOrganizationId,
      after,
      signal,
    );

    if (!page) {
      return { workspaces, isComplete: false };
    }

    workspaces.push(
      ...page.nodes.map(
        ({ id, name, sprints, releases, projects, relatedWorkspaces }) => ({
          id,
          name: name ?? "",
          zenhubOrganizationId,
          zenhubOrganizationName,
          isActive:
            sprints.totalCount > 0 ||
            releases.totalCount > 0 ||
            projects.totalCount > 0 ||
            relatedWorkspaces.totalCount > 0,
        }),
      ),
    );

    const { hasNextPage, endCursor } = page.pageInfo;
    after = hasNextPage ? (endCursor ?? null) : null;
  } while (after);

  return { workspaces, isComplete: true };
}

/** The ids of the organization's workspaces the viewer viewed recently. */
export async function getRecentlyViewedWorkspaceIds(
  zenhubOrganizationId: string,
  signal: AbortSignal,
): Promise<string[]> {
  const result = await executeQuery(
    getRecentlyViewedWorkspacesQueryDocument,
    { zenhubOrganizationId },
    signal,
  );

  return (result.data?.recentlyViewedWorkspaces.nodes ?? []).map(
    ({ id }) => id,
  );
}

/**
 * The workspace with this name, found by one search so that a workspace given
 * in the URL is found without listing them all.
 *
 * The search matches loosely and reaches other organizations' workspaces, so
 * take an exact match the viewer can open, if there is one.
 */
export async function findWorkspace(
  workspaceName: string,
  signal: AbortSignal,
): Promise<Workspace | null> {
  const result = await executeQuery(
    getWorkspaceQueryDocument,
    { workspaceName },
    signal,
  );

  const workspaces = result.data?.viewer?.searchWorkspaces?.nodes ?? [];

  const accessible = workspaces.filter(
    ({ viewerPermission }) => viewerPermission !== "NONE",
  );

  const workspace =
    accessible.find(({ name }) => name === workspaceName) ??
    accessible[0] ??
    workspaces[0];

  if (!workspace) {
    console.warn("No workspaces", { result });
    return null;
  }

  return {
    id: workspace.id,
    name: workspace.name ?? "",
    zenhubOrganizationId: workspace.zenhubOrganization.id,
    zenhubOrganizationName: workspace.zenhubOrganization.name ?? "",
  };
}

/** The workspace's open sprints, and the active one. */
export async function getWorkspaceSprints(
  workspaceId: string,
  signal: AbortSignal,
) {
  const result = await executeQuery(
    getWorkspaceSprintsQueryDocument,
    { workspaceId },
    signal,
  );

  const workspace = result.data?.workspace;

  if (!workspace) {
    console.warn("No workspace", { result });
    return { sprints: [], activeSprint: null };
  }

  return {
    sprints: workspace.sprints.nodes,
    activeSprint: workspace.activeSprint ?? null,
  };
}

/** The workspace's id, default repository and pipelines, from its name. */
export async function getWorkspaceDetails(
  workspaceName: string,
  signal: AbortSignal,
) {
  const workspaceId = (await findWorkspace(workspaceName, signal))?.id;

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
