import { describe, expect, it, vi } from "vitest";

// The client uses the store, which needs a browser.
vi.mock("../client", () => ({}));

import { getFieldVariables, toGraphNode } from "../graph-data";
import type { GitHubIssueFragment } from "../gql/graphql";

const projectId = "PVT_1";
const rootRef = { owner: "octo-org", repo: "app", number: 1 };

function makeIssue(
  overrides: Partial<GitHubIssueFragment> = {},
  item?: {
    projectId?: string;
    status?: string;
    iteration?: string;
    estimate?: number;
  },
): GitHubIssueFragment {
  return {
    id: "I_2",
    number: 2,
    title: "Do the thing",
    body: "",
    url: "https://github.com/octo-org/app/issues/2",
    state: "OPEN",
    repository: { name: "app", owner: { login: "octo-org" } },
    assignees: { nodes: [{ login: "octocat" }] },
    blockedBy: { nodes: [] },
    blocking: { nodes: [] },
    projectItems: {
      nodes: item
        ? [
            {
              project: { id: item.projectId ?? projectId },
              status: item.status ? { name: item.status } : null,
              iteration: item.iteration ? { title: item.iteration } : null,
              estimate:
                item.estimate !== undefined ? { number: item.estimate } : null,
            },
          ]
        : [],
    },
    ...overrides,
  };
}

const context = {
  projectId,
  rootRef,
  iteration: "Iteration 2",
  blockingIds: ["I_3"],
  isExternal: false,
};

describe("toGraphNode", () => {
  it("takes the status, iteration and estimate from the project's item", () => {
    const node = toGraphNode(
      makeIssue(
        {},
        { status: "In progress", iteration: "Iteration 2", estimate: 3 },
      ),
      context,
    );

    expect(node).toEqual({
      id: "I_2",
      displayId: "2",
      title: "Do the thing",
      body: undefined,
      htmlUrl: "https://github.com/octo-org/app/issues/2",
      isExternal: undefined,
      assignees: ["octocat"],
      parentIds: ["I_3"],
      status: "In progress",
      isClosed: false,
      estimate: 3,
      iterations: ["Iteration 2"],
      isInChosenIteration: true,
    });
  });

  it("ignores other projects' items", () => {
    const node = toGraphNode(
      makeIssue({}, { projectId: "PVT_other", status: "Done", estimate: 5 }),
      context,
    );

    expect(node.status).toBe("No status");
    expect(node.estimate).toBeUndefined();
    expect(node.iterations).toEqual([]);
    expect(node.isInChosenIteration).toBe(false);
  });

  it("gives closed issues the closed status", () => {
    const node = toGraphNode(
      makeIssue({ state: "CLOSED" }, { status: "In progress" }),
      context,
    );

    expect(node.status).toBe("Closed");
    expect(node.isClosed).toBe(true);
  });

  it("marks external issues, and names their repository", () => {
    const node = toGraphNode(
      makeIssue({
        repository: { name: "api", owner: { login: "octo-org" } },
      }),
      { ...context, isExternal: true },
    );

    expect(node.isExternal).toBe(true);
    expect(node.displayId).toBe("api#2");
  });

  it("isn't in the chosen iteration when none is chosen", () => {
    const node = toGraphNode(makeIssue({}, { iteration: "Iteration 2" }), {
      ...context,
      iteration: "",
    });

    expect(node.isInChosenIteration).toBe(false);
  });
});

describe("getFieldVariables", () => {
  it("only asks for the fields the project has", () => {
    expect(
      getFieldVariables({
        id: projectId,
        title: "Roadmap",
        statusField: { name: "Status", options: [] },
        iterationField: null,
        estimateFieldName: "Points",
      }),
    ).toEqual({
      statusField: "Status",
      withStatus: true,
      iterationField: "",
      withIteration: false,
      estimateField: "Points",
      withEstimate: true,
    });
  });
});
