import type { ContainerStatus, DependencyWriter } from "../types";
import { executeMutation, executeQuery } from "./client";
import type {
  GetGitHubProjectParentIssuesQuery,
  GetGitHubProjectQuery,
  ProjectV2FieldType,
  ProjectV2SingleSelectFieldOptionColor,
} from "./gql/graphql";
import {
  addBlockedByMutationDocument,
  getIssueTitleQueryDocument,
  getProjectParentIssuesQueryDocument,
  getProjectQueryDocument,
  getProjectsQueryDocument,
  removeBlockedByMutationDocument,
} from "./queries";
import {
  formatIssueRef,
  formatProjectRef,
  parseProjectRef,
  type IssueRef,
} from "./scope";

// The colours of GitHub's status options, lightened like the other
// providers' status colours, so issue text can be read on them.
const optionColors: Record<ProjectV2SingleSelectFieldOptionColor, string> = {
  BLUE: "#b6d7ff",
  GRAY: "#dfe2e5",
  GREEN: "#b8e6c3",
  ORANGE: "#ffd8b5",
  PINK: "#ffcce6",
  PURPLE: "#ddccff",
  RED: "#ffc8c8",
  YELLOW: "#fff1b3",
};

// Number fields that hold estimates, by their usual names.
const ESTIMATE_FIELD_NAMES = ["estimate", "story points", "points", "size"];

type ProjectField = NonNullable<
  NonNullable<
    Extract<
      NonNullable<GetGitHubProjectQuery["repositoryOwner"]>,
      { projectV2?: unknown }
    >["projectV2"]
  >["fields"]["nodes"]
>[number];

export interface ProjectIteration {
  id: string;
  title: string;
  /** E.g. "2025-01-31". */
  startDate: string;
  /** In days. */
  duration: number;
}

/**
 * What's needed from the project to graph its issues: its id, and its status,
 * iteration and estimate fields, which issues' values are asked for by name.
 */
export interface ProjectDetails {
  id: string;
  title: string;
  statusField: {
    name: string;
    options: readonly ContainerStatus[];
  } | null;
  iterationField: {
    name: string;
    iterations: readonly ProjectIteration[];
  } | null;
  estimateFieldName: string | null;
}

/** The first of the fields of the type, and with the name if given. */
function getField(
  fields: readonly ProjectField[],
  dataType: ProjectV2FieldType,
  name?: (name: string) => boolean,
) {
  return fields.find(
    (field) =>
      !!field &&
      "dataType" in field &&
      field.dataType === dataType &&
      (!name || name(field.name)),
  );
}

export async function getProject(
  container: string,
  signal: AbortSignal,
): Promise<ProjectDetails> {
  const projectRef = parseProjectRef(container);

  if (!projectRef) {
    throw new Error(`Not a GitHub project: ${container}`);
  }

  const data = await executeQuery(getProjectQueryDocument, projectRef, signal);
  const owner = data.repositoryOwner;
  const project = owner && "projectV2" in owner ? owner.projectV2 : null;

  if (!project) {
    throw new Error(`No GitHub project: ${container}`);
  }

  const fields = project.fields.nodes ?? [];

  // Projects have a "Status" field to begin with, which can be renamed.
  const statusField =
    getField(fields, "SINGLE_SELECT", (name) => name === "Status") ??
    getField(fields, "SINGLE_SELECT", (name) => /status/i.test(name));
  const iterationField = getField(fields, "ITERATION");
  const estimateField = getField(fields, "NUMBER", (name) =>
    ESTIMATE_FIELD_NAMES.includes(name.toLowerCase()),
  );

  return {
    id: project.id,
    title: project.title,
    statusField:
      statusField && "options" in statusField
        ? {
            name: statusField.name,
            options: statusField.options.map(({ name, color }) => ({
              name,
              color: optionColors[color],
            })),
          }
        : null,
    iterationField:
      iterationField && "configuration" in iterationField
        ? {
            name: iterationField.name,
            iterations: [
              ...iterationField.configuration.completedIterations,
              ...iterationField.configuration.iterations,
            ],
          }
        : null,
    estimateFieldName:
      estimateField && "name" in estimateField ? estimateField.name : null,
  };
}

export async function getStatuses(
  container: string,
  signal: AbortSignal,
): Promise<readonly ContainerStatus[]> {
  const project = await getProject(container, signal);

  return project.statusField?.options ?? [];
}

export interface ProjectSummary {
  /** As kept in the URL, e.g. "owner/1". */
  ref: string;
  title: string;
  owner: string;
  closed: boolean;
}

/** The projects of the user, and of their organisations. */
export async function getProjects(
  signal: AbortSignal,
): Promise<ProjectSummary[]> {
  const { viewer } = await executeQuery(getProjectsQueryDocument, {}, signal);

  const owners = [
    { login: viewer.login, projects: viewer.projectsV2.nodes },
    ...(viewer.organizations.nodes ?? []).flatMap((organization) =>
      organization
        ? [
            {
              login: organization.login,
              projects: organization.projectsV2.nodes,
            },
          ]
        : [],
    ),
  ];

  return owners.flatMap(({ login, projects }) =>
    (projects ?? []).flatMap((project) =>
      project
        ? [
            {
              ref: formatProjectRef({ owner: login, number: project.number }),
              title: project.title,
              owner: login,
              closed: project.closed,
            },
          ]
        : [],
    ),
  );
}

export interface ParentIssue {
  /** As kept in the URL, e.g. "owner/repo#1". */
  ref: string;
  title: string;
  isClosed: boolean;
}

// Projects can have many thousands of items. Beyond this, parent issues can
// still be entered by number.
const MAX_ITEM_PAGES = 20;

/** The project's issues that have sub-issues. */
export async function getParentIssues(
  projectId: string,
  signal: AbortSignal,
): Promise<ParentIssue[]> {
  const parentIssues: ParentIssue[] = [];
  let after: string | null = null;
  let pages = 0;

  do {
    const data: GetGitHubProjectParentIssuesQuery = await executeQuery(
      getProjectParentIssuesQueryDocument,
      { projectId, after },
      signal,
    );
    const items =
      data.node && "items" in data.node ? data.node.items : undefined;

    if (!items) {
      break;
    }

    for (const item of items.nodes ?? []) {
      const issue = item?.content;

      if (!issue || !("subIssuesSummary" in issue)) {
        continue;
      }

      if (!issue.subIssuesSummary.total) {
        continue;
      }

      parentIssues.push({
        ref: formatIssueRef({
          owner: issue.repository.owner.login,
          repo: issue.repository.name,
          number: issue.number,
        }),
        title: issue.title,
        isClosed: issue.state === "CLOSED",
      });
    }

    after = items.pageInfo.hasNextPage
      ? (items.pageInfo.endCursor ?? null)
      : null;
    pages++;
  } while (after && pages < MAX_ITEM_PAGES);

  return parentIssues;
}

export async function getIssueTitle(
  issueRef: IssueRef,
  signal: AbortSignal,
): Promise<string | null> {
  const data = await executeQuery(
    getIssueTitleQueryDocument,
    { owner: issueRef.owner, repo: issueRef.repo, number: issueRef.number },
    signal,
  );

  return data.repository?.issue?.title ?? null;
}

// Graph node ids are the issues' GitHub node ids (see graph-data.ts), which
// is what the mutations take.
export const githubDependencyWriter: DependencyWriter = {
  async addDependency(blocking, blocked, signal) {
    await executeMutation(
      addBlockedByMutationDocument,
      { issueId: blocked.id, blockingIssueId: blocking.id },
      signal ?? new AbortController().signal,
    );
  },

  async removeDependency(blocking, blocked, signal) {
    await executeMutation(
      removeBlockedByMutationDocument,
      { issueId: blocked.id, blockingIssueId: blocking.id },
      signal ?? new AbortController().signal,
    );
  },
};
