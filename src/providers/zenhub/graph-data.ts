import {
  createClient,
  fetchExchange,
  OperationResult,
  DocumentInput,
} from "urql";
import { AnyVariables } from "@urql/core";
import { authExchange } from "@urql/exchange-auth";
import { cacheExchange } from "@urql/exchange-graphcache";
import { pipe, subscribe } from "wonka";

import { APIKeyAtom, store } from "../../store/atoms";
import {
  getWorkspaceQueryDocument,
  getRepoAndPipelinesQueryDocument,
  getIssueByNumberQueryDocument,
  getAllEpicsBySearchQueryDocument,
  getAllOrganizationsQueryDocument,
  getEpicChildIssuesQueryDocument,
  getSimpleIssueByNumberQueryDocument,
  createBlockageMutationDocument,
  deleteIssueDependencyMutationDocument,
} from "./queries";
import { makeDefaultStorage } from "./cache-exchange-storage";
import { GetEpicChildIssuesQuery } from "./gql/graphql";
import type { NodeDependencyWriter } from "../../data/dependency-changes";
import type { GraphNodeData } from "../../graph/types";

declare global {
  interface Window {
    zdgDebugInfo: any;
  }
}

interface AppSettings {
  showNonEpicBlockedIssues: boolean;
}

const zenhubEndpointUrl =
  import.meta.env.VITE_ZENHUB_ENDPOINT_URL ||
  process.env.NEXT_PUBLIC_ZENHUB_ENDPOINT_URL;

if (!zenhubEndpointUrl) {
  throw new Error("Zenhub endpoint URL is required");
}

const storage = makeDefaultStorage({
  idbName: "graphcache-store", // Unique name for the database
  maxAge: 60, // Data expiration in minutes.
});

// Add this function to clear the cache
export async function clearGraphCache() {
  await storage.clear();
}

const cache = cacheExchange({
  storage,
  keys: {
    // Estimate doesn't have an id, this tells URQL to embed Estimate objects in their parent.
    Estimate: () => null,
  },
  resolvers: {
    // Define resolvers if needed for custom field resolution
  },
  updates: {
    // Update logic for mutations if needed
  },
});

export const client = createClient({
  url: zenhubEndpointUrl,
  exchanges: [
    authExchange(async (utils) => {
      return {
        addAuthToOperation(operation) {
          const zenhubAPIKey = store.get(APIKeyAtom);

          if (!zenhubAPIKey) {
            console.warn("No Zenhub API key");
            return operation;
          }

          return utils.appendHeaders(operation, {
            Authorization: `Bearer ${zenhubAPIKey}`,
          });
        },
        didAuthError(error, operation) {
          console.log("didAuthError", { error, operation });

          return !!error;
        },
        async refreshAuth() {},
      };
    }),
    cache,
    fetchExchange,
  ],
  // exchanges: [cacheExchange, fetchExchange],
});

function executeQuery<Data, Variables extends AnyVariables>(
  query: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<OperationResult<Data, Variables>> {
  // TODO: Rewrite this to be a URQL exchange?
  return new Promise((resolve) => {
    const { unsubscribe } = pipe(
      client.query(query, variables),
      subscribe((result) => {
        // console.info("executeQuery", result);
        resolve(result);
      }),
    );

    signal.addEventListener("abort", () => {
      unsubscribe();
    });
  });
}

function executeMutation<Data, Variables extends AnyVariables>(
  mutation: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<OperationResult<Data, Variables>> {
  return new Promise((resolve) => {
    const { unsubscribe } = pipe(
      client.mutation(mutation, variables),
      subscribe((result) => {
        resolve(result);
      }),
    );

    signal.addEventListener("abort", () => {
      unsubscribe();
    });
  });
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

function getZenhubIds(node: GraphNodeData) {
  const { zenhubIssueId, repositoryGhId } = node;

  if (!zenhubIssueId || !repositoryGhId) {
    throw new Error(`Missing Zenhub ids for issue ${node.id}`);
  }

  return { zenhubIssueId, repositoryGhId, issueNumber: parseInt(node.id, 10) };
}

/** Applies dependency edits to Zenhub. */
export const zenhubDependencyWriter: NodeDependencyWriter<GraphNodeData> = {
  async addDependency(blocking, blocked) {
    await createBlockage({
      blockingZenhubIssueId: getZenhubIds(blocking).zenhubIssueId,
      blockedZenhubIssueId: getZenhubIds(blocked).zenhubIssueId,
    });
  },

  async removeDependency(blocking, blocked) {
    const blockingIds = getZenhubIds(blocking);

    await deleteIssueDependency({
      repositoryGhId: blockingIds.repositoryGhId,
      blockingIssueNumber: blockingIds.issueNumber,
      blockedIssueNumber: getZenhubIds(blocked).issueNumber,
    });
  },
};

type Issue = NonNullable<
  GetEpicChildIssuesQuery["issueByInfo"]["githubChildIssues"]
>["nodes"][0];
type ExtendedIssue = Issue & { isNonEpicIssue?: boolean };

function getNonEpicIssues(
  issues: ExtendedIssue[],
  relationshipProperty: "blockingIssues" | "blockedIssues",
) {
  return issues.map((issue) =>
    issue[relationshipProperty].nodes.filter(
      (relatedIssue) =>
        !issues.some((issue) => issue.number === relatedIssue.number),
    ),
  );
}

async function getAllIssues(
  issues: ExtendedIssue[],
  variables: { workspaceId: string; repositoryGhId: number },
  appSettings: AppSettings,
  signal: AbortSignal,
) {
  const { workspaceId, repositoryGhId } = variables;

  const nonEpicBlockingIssues = getNonEpicIssues(issues, "blockingIssues");

  const nonEpicIssues = [
    ...nonEpicBlockingIssues,
    ...(appSettings.showNonEpicBlockedIssues
      ? getNonEpicIssues(issues, "blockedIssues")
      : []),
  ].flatMap((a) => a);

  const dedupedNonEpicIssues = Object.values(
    nonEpicIssues.reduce(
      (
        issueMap: {
          [key: string]: ReturnType<typeof getNonEpicIssues>[0][0];
          // NonNullable<GetEpicLinkedIssuesQuery["linkedIssues"]>["nodes"][0]["blockingIssues"]["nodes"][0]
        },
        issue,
      ) => {
        issueMap[issue.number] = issue;
        return issueMap;
      },
      {},
    ),
  );

  if (dedupedNonEpicIssues.length === 0) {
    return issues;
  }

  // FIXME: Find a way to avoid making a query per single issue!
  const nonEpicIssuesFull = await Promise.all(
    dedupedNonEpicIssues.map(async (issue) => {
      const result = await executeQuery(
        getIssueByNumberQueryDocument,
        {
          workspaceId,
          repositoryGhId,
          issueNumber: issue.number,
        },
        signal,
      );
      // const result = await client.query(getIssueByNumberQueryDocument, {
      //   workspaceId,
      //   repositoryGhId,
      //   issueNumber: issue.number,
      // });

      if (!result.data?.issueByInfo) {
        console.warn("No issueByInfo", { issue });
        return null;
      }

      const { issueByInfo } = result.data;

      return { ...issueByInfo, isNonEpicIssue: true };
    }),
  );

  const allIssues = [...issues, ...nonEpicIssuesFull].filter(
    (issue) => !!issue,
  );

  return getAllIssues(allIssues, variables, appSettings, signal);
}

async function getLinkedIssues(
  {
    workspaceId,
    repositoryId,
    repositoryGhId,
    epicIssueNumber,
    pipelineIds,
  }: {
    workspaceId: string;
    repositoryId: string;
    repositoryGhId: number;
    epicIssueNumber: number;
    pipelineIds: string[];
  },
  appSettings: AppSettings,
  signal: AbortSignal,
) {
  const result = await executeQuery(
    getEpicChildIssuesQueryDocument,
    {
      workspaceId,
      // repositoryId,
      repositoryGhId,
      epicIssueNumber,
      pipelineIds,
    },
    signal,
  );

  if (!result.data?.issueByInfo?.githubChildIssues) {
    console.warn("No linkedIssues", { result });
    return [];
  }

  const { issueByInfo } = result.data;

  return getAllIssues(
    issueByInfo.githubChildIssues.nodes,
    {
      workspaceId,
      repositoryGhId,
    },
    appSettings,
    signal,
  );
}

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
// Maybe DRY with `getGraphData()`.
export async function getEpicInfo(
  workspaceName: string,
  epicIssueNumber: number,
  // FIXME: Use a shared signal, remove this default value.
  signal: AbortSignal = new AbortController().signal,
) {
  const workspaceResult = await executeQuery(
    getWorkspaceQueryDocument,
    {
      workspaceName,
    },
    signal,
  );

  if (!workspaceResult.data?.viewer?.searchWorkspaces?.nodes) {
    console.warn("No workspaces", { workspaceResult });
    return null;
  }

  const {
    viewer: {
      searchWorkspaces: {
        nodes: [{ id: workspaceId }],
      },
    },
  } = workspaceResult.data;

  const repoAndPipelinesResult = await executeQuery(
    getRepoAndPipelinesQueryDocument,
    {
      workspaceId,
    },
    signal,
  );

  if (!repoAndPipelinesResult.data?.workspace?.defaultRepository) {
    console.warn("No workspace", { repoAndPipelinesResult });
    return null;
  }

  const {
    workspace: {
      defaultRepository: { ghId: repositoryGhId },
    },
  } = repoAndPipelinesResult.data;

  const result = await executeQuery(
    getSimpleIssueByNumberQueryDocument,
    {
      repositoryGhId,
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

export async function getGraphData(
  workspaceName: string,
  sprintName: string,
  epicIssueNumber: number,
  appSettings: { showNonEpicBlockedIssues: boolean },
  signal: AbortSignal,
) {
  const workspaceResult = await executeQuery(
    getWorkspaceQueryDocument,
    {
      workspaceName,
    },
    signal,
  );

  if (!workspaceResult.data?.viewer?.searchWorkspaces?.nodes) {
    console.warn("No workspaces", { workspaceResult });
    return null;
  }

  const {
    viewer: {
      searchWorkspaces: {
        nodes: [{ id: workspaceId }],
      },
    },
  } = workspaceResult.data;

  const repoAndPipelinesResult = await executeQuery(
    getRepoAndPipelinesQueryDocument,
    {
      workspaceId,
    },
    signal,
  );

  if (!repoAndPipelinesResult.data?.workspace?.defaultRepository) {
    console.warn("No workspace", { repoAndPipelinesResult });
    return null;
  }

  const {
    workspace: {
      defaultRepository: { id: repositoryId, ghId: repositoryGhId },
      pipelinesConnection: { nodes: pipelines },
    },
  } = repoAndPipelinesResult.data;

  /*
  const repoAndPipelinesResult = await executeQuery(
    getRepoAndPipelinesQueryDocument,
    {
      workspaceId,
    },
    signal,
  );

  if (!repoAndPipelinesResult.data?.workspace?.defaultRepository) {
    console.warn("No defaultRepository", { repoAndPipelinesResult });
    return null;
  }

  const {
    workspace: {
      defaultRepository: { id: repositoryId, ghId: repositoryGhId },
      pipelinesConnection: { nodes: pipelines },
    },
  } = repoAndPipelinesResult.data;
  */

  const linkedIssues = await getLinkedIssues(
    {
      workspaceId,
      repositoryId,
      repositoryGhId,
      epicIssueNumber,
      pipelineIds: pipelines.map((pipeline) => pipeline.id),
    },
    appSettings,
    signal,
  );

  const epicGraphData = linkedIssues
    .map((issue) => {
      if (!issue.pipelineIssue?.pipeline) {
        console.warn("No pipeline", { issue });
        return null;
      }

      const {
        id: zenhubIssueId,
        number: id,
        title,
        body,
        htmlUrl,
        state,
        isNonEpicIssue,
        assignees: { nodes: assignees },
        blockingIssues,
        pipelineIssue: {
          pipeline: { name: pipelineName },
        },
        estimate,
        sprints,
      } = issue;
      return {
        id: `${id}`,
        // Needed for persisting dependency edits via Zenhub GraphQL mutations.
        zenhubIssueId,
        repositoryGhId,
        title,
        body: body ?? undefined,
        htmlUrl,
        isNonEpicIssue,
        assignees: assignees.map(({ login }) => login),
        parentIds: blockingIssues.nodes.map(({ number }) => `${number}`),
        pipelineName: state === "CLOSED" ? "Closed" : pipelineName,
        estimate: estimate?.value,
        // Sprint names are nullable in the schema, though always set in practice.
        sprints: sprints.nodes.flatMap(({ name }) => (name ? [name] : [])),
        isChosenSprint: sprints.nodes.some(({ name }) => name === sprintName),
      };
    })
    .filter((issue) => !!issue);

  const issueByNumberResult = await client.query(
    getIssueByNumberQueryDocument,
    {
      workspaceId,
      repositoryGhId,
      issueNumber: epicIssueNumber,
    },
  );

  if (!issueByNumberResult.data?.issueByInfo) {
    console.warn("No issueByInfo", { issueByNumberResult });
    return null;
  }

  const { issueByInfo: epicIssue } = issueByNumberResult.data;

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

  return {
    graphData: epicGraphData,
    epicIssue,
  };
}
