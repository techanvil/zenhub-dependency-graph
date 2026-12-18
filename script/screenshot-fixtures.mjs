/**
 * Made-up GitHub data for script/screenshots.mjs: a fictional project and
 * parent issue, answered in place of GitHub's GraphQL API. The people,
 * organisation and repositories are invented.
 */

export const OWNER = "acme";
export const REPO = "rocket";
export const PROJECT_NUMBER = 7;
export const ROOT_NUMBER = 100;
export const ITERATION = "Sprint 14";

const PROJECT_ID = "PVT_rocket";
const ROOT_TITLE = "Launch the new onboarding flow";

const statuses = [
  { name: "Backlog", color: "GRAY" },
  { name: "Todo", color: "BLUE" },
  { name: "In progress", color: "YELLOW" },
  { name: "In review", color: "PURPLE" },
  { name: "Done", color: "GREEN" },
];

const iterations = [
  { title: "Sprint 13", startDate: "2026-11-16" },
  { title: "Sprint 14", startDate: "2026-11-30" },
  { title: "Sprint 15", startDate: "2026-12-14" },
];

/**
 * The parent issue's sub-issues, and the issues elsewhere that block them.
 * `blockedBy` gives issue keys: a number in acme/rocket, or "repo#number".
 */
const issues = [
  {
    key: 101,
    title: "Define onboarding event schema",
    status: "Done",
    estimate: 3,
    sprint: "Sprint 13",
    assignees: ["mira-k"],
  },
  {
    key: 102,
    title: "Add user preferences API endpoint",
    status: "Done",
    closed: true,
    estimate: 5,
    sprint: "Sprint 13",
    assignees: ["devon-o"],
  },
  {
    key: 103,
    title: "Persist onboarding progress",
    status: "In review",
    estimate: 3,
    sprint: "Sprint 14",
    assignees: ["devon-o"],
    blockedBy: [101, 102],
  },
  {
    key: 104,
    title: "Welcome screen UI",
    status: "In progress",
    estimate: 5,
    sprint: "Sprint 14",
    assignees: ["lena-p"],
    blockedBy: ["ui#41"],
  },
  {
    key: 105,
    title: "Workspace setup wizard",
    status: "In progress",
    estimate: 8,
    sprint: "Sprint 14",
    assignees: ["lena-p", "sam-r"],
    blockedBy: [103, 104],
    body: `Walk new users through naming their workspace, choosing a template and connecting their first integration.

### Acceptance criteria

- [x] Three steps, using the design system's \`Stepper\`
- [x] Progress is saved after each step (#103)
- [ ] Steps can be skipped, and resumed from the checklist
- [ ] Works with a keyboard and a screen reader

Designs: _Onboarding v2 › Wizard_ in the design file.`,
  },
  {
    key: 106,
    title: "Invite teammates step",
    status: "Todo",
    estimate: 3,
    sprint: "Sprint 14",
    assignees: ["sam-r"],
    blockedBy: [105],
  },
  {
    key: 107,
    title: "Import a sample project",
    status: "Todo",
    estimate: 5,
    sprint: "Sprint 15",
    assignees: ["mira-k"],
    blockedBy: [101, "api#88"],
  },
  {
    key: 108,
    title: "Onboarding checklist widget",
    status: "Todo",
    estimate: 5,
    sprint: "Sprint 15",
    assignees: ["lena-p"],
    blockedBy: [103, 107],
  },
  {
    key: 109,
    title: "Track the onboarding funnel",
    status: "Backlog",
    estimate: 3,
    assignees: [],
    blockedBy: [103],
  },
  {
    key: 110,
    title: "Email nudges for unfinished onboarding",
    status: "Backlog",
    estimate: 3,
    assignees: [],
    blockedBy: [108],
  },
  {
    key: 111,
    title: "Accessibility audit of onboarding",
    status: "Backlog",
    estimate: 2,
    assignees: [],
    blockedBy: [105, 108],
  },
  {
    key: 112,
    title: "Roll out behind a feature flag",
    status: "Backlog",
    estimate: 2,
    assignees: ["devon-o"],
    blockedBy: [106, 109, 110, 111],
  },
  {
    key: "ui#41",
    title: "Stepper component",
    status: "In progress",
    estimate: 3,
    sprint: "Sprint 14",
    assignees: ["kit-w"],
    external: true,
  },
  {
    key: "api#88",
    title: "Rate-limit preference writes",
    status: "Done",
    closed: true,
    estimate: 2,
    sprint: "Sprint 13",
    assignees: ["devon-o"],
    external: true,
  },
];

function parseKey(key) {
  if (typeof key === "number") {
    return { repo: REPO, number: key };
  }

  const [repo, number] = key.split("#");
  return { repo, number: Number(number) };
}

function issueId(key) {
  const { repo, number } = parseKey(key);
  return `I_${repo}_${number}`;
}

function toIssue(issue) {
  const { repo, number } = parseKey(issue.key);
  const blocking = issues.filter(({ blockedBy = [] }) =>
    blockedBy.includes(issue.key),
  );

  return {
    __typename: "Issue",
    id: issueId(issue.key),
    number,
    title: issue.title,
    body:
      issue.body ??
      `Part of ${OWNER}/${REPO}#${ROOT_NUMBER}.\n\nSee the onboarding brief for details.`,
    url: `https://github.com/${OWNER}/${repo}/issues/${number}`,
    state: issue.closed ? "CLOSED" : "OPEN",
    repository: {
      __typename: "Repository",
      name: repo,
      owner: { __typename: "Organization", login: OWNER },
    },
    assignees: {
      __typename: "UserConnection",
      nodes: issue.assignees.map((login) => ({ __typename: "User", login })),
    },
    blockedBy: {
      __typename: "IssueConnection",
      nodes: (issue.blockedBy ?? []).map((key) => ({
        __typename: "Issue",
        id: issueId(key),
      })),
    },
    blocking: {
      __typename: "IssueConnection",
      nodes: blocking.map(({ key }) => ({
        __typename: "Issue",
        id: issueId(key),
      })),
    },
    projectItems: {
      __typename: "ProjectV2ItemConnection",
      nodes: [
        {
          __typename: "ProjectV2Item",
          project: { __typename: "ProjectV2", id: PROJECT_ID },
          status: {
            __typename: "ProjectV2ItemFieldSingleSelectValue",
            name: issue.status,
          },
          iteration: issue.sprint
            ? {
                __typename: "ProjectV2ItemFieldIterationValue",
                title: issue.sprint,
              }
            : null,
          estimate: {
            __typename: "ProjectV2ItemFieldNumberValue",
            number: issue.estimate,
          },
        },
      ],
    },
  };
}

const issuesById = new Map(
  issues.map((issue) => [issueId(issue.key), toIssue(issue)]),
);

const subIssues = issues
  .filter(({ external }) => !external)
  .map(({ key }) => issuesById.get(issueId(key)));

const rootIssue = {
  __typename: "Issue",
  id: issueId(ROOT_NUMBER),
  number: ROOT_NUMBER,
  title: ROOT_TITLE,
  state: "OPEN",
  repository: {
    __typename: "Repository",
    name: REPO,
    owner: { __typename: "Organization", login: OWNER },
  },
  subIssuesSummary: {
    __typename: "SubIssuesSummary",
    total: subIssues.length,
  },
};

const project = {
  __typename: "ProjectV2",
  id: PROJECT_ID,
  number: PROJECT_NUMBER,
  title: "Rocket roadmap",
  closed: false,
};

const responses = {
  GetGitHubProjects: () => ({
    viewer: {
      __typename: "User",
      id: "U_viewer",
      login: "mira-k",
      projectsV2: { __typename: "ProjectV2Connection", nodes: [] },
      organizations: {
        __typename: "OrganizationConnection",
        nodes: [
          {
            __typename: "Organization",
            id: "O_acme",
            login: OWNER,
            projectsV2: { __typename: "ProjectV2Connection", nodes: [project] },
          },
        ],
      },
    },
  }),

  GetGitHubProject: () => ({
    repositoryOwner: {
      __typename: "Organization",
      id: "O_acme",
      projectV2: {
        ...project,
        fields: {
          __typename: "ProjectV2FieldConfigurationConnection",
          nodes: [
            {
              __typename: "ProjectV2Field",
              id: "F_title",
              name: "Title",
              dataType: "TITLE",
            },
            {
              __typename: "ProjectV2SingleSelectField",
              id: "F_status",
              name: "Status",
              dataType: "SINGLE_SELECT",
              options: statuses.map(({ name, color }) => ({
                __typename: "ProjectV2SingleSelectFieldOption",
                id: `O_${name}`,
                name,
                color,
              })),
            },
            {
              __typename: "ProjectV2IterationField",
              id: "F_sprint",
              name: "Sprint",
              dataType: "ITERATION",
              configuration: {
                __typename: "ProjectV2IterationFieldConfiguration",
                completedIterations: iterations.slice(0, 1).map(toIteration),
                iterations: iterations.slice(1).map(toIteration),
              },
            },
            {
              __typename: "ProjectV2Field",
              id: "F_estimate",
              name: "Estimate",
              dataType: "NUMBER",
            },
          ],
        },
      },
    },
  }),

  GetGitHubProjectParentIssues: () => ({
    node: {
      ...project,
      items: {
        __typename: "ProjectV2ItemConnection",
        pageInfo: {
          __typename: "PageInfo",
          hasNextPage: false,
          endCursor: null,
        },
        nodes: [
          { __typename: "ProjectV2Item", id: "PVTI_root", content: rootIssue },
        ],
      },
    },
  }),

  GetGitHubIssueTitle: () => ({
    repository: {
      __typename: "Repository",
      id: "R_rocket",
      issue: { __typename: "Issue", id: rootIssue.id, title: ROOT_TITLE },
    },
  }),

  GetGitHubRootIssue: () => ({
    repository: {
      __typename: "Repository",
      id: "R_rocket",
      issue: {
        __typename: "Issue",
        id: rootIssue.id,
        title: ROOT_TITLE,
        subIssues: {
          __typename: "IssueConnection",
          pageInfo: {
            __typename: "PageInfo",
            hasNextPage: false,
            endCursor: null,
          },
          nodes: subIssues,
        },
      },
    },
  }),

  GetGitHubIssuesById: ({ ids }) => ({
    nodes: ids.map((id) => issuesById.get(id) ?? null),
  }),
};

function toIteration({ title, startDate }) {
  return {
    __typename: "ProjectV2IterationFieldIteration",
    id: `IT_${title}`,
    title,
    startDate,
    duration: 14,
  };
}

/** The response to a GraphQL request, or null for one it doesn't know. */
export function getResponse(operationName, variables) {
  const response = responses[operationName];

  return response ? { data: response(variables ?? {}) } : null;
}
