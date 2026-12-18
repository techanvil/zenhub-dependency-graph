import { describe, expect, it } from "vitest";

import type { OrganizationWorkspace } from "../api";
import { groupWorkspaces } from "../WorkspaceSelect";

function workspace(
  id: string,
  name: string,
  isActive = false,
): OrganizationWorkspace {
  return {
    id,
    name,
    zenhubOrganizationId: "org",
    zenhubOrganizationName: "Org",
    isActive,
  };
}

const workspaces = [
  workspace("u2", "Untitled - 2 - 2018-01-01"),
  workspace("play", "Playground", true),
  workspace("u1", "Untitled - 1 - 2017-01-01"),
  workspace("exec", "Execution", true),
  workspace("test", "A test"),
  workspace("master", "Master", true),
];

function summarize({
  groups,
  hiddenCount,
}: ReturnType<typeof groupWorkspaces>) {
  return {
    groups: groups.map(({ label, options }) => [
      label,
      options.map(({ value }) => value),
    ]),
    hiddenCount,
  };
}

describe("groupWorkspaces", () => {
  it("shows those viewed recently, in that order, then those in use", () => {
    expect(
      summarize(
        groupWorkspaces({
          workspaces,
          recentIds: ["play", "exec", "elsewhere"],
          chosenId: null,
          showAll: false,
        }),
      ),
    ).toEqual({
      groups: [
        ["Recently viewed", ["play", "exec"]],
        ["In use", ["master"]],
      ],
      hiddenCount: 3,
    });
  });

  it("shows the others when asked, named before untitled", () => {
    expect(
      summarize(
        groupWorkspaces({
          workspaces,
          recentIds: [],
          chosenId: null,
          showAll: true,
        }),
      ),
    ).toEqual({
      groups: [
        ["In use", ["exec", "master", "play"]],
        ["Others", ["test", "u1", "u2"]],
      ],
      hiddenCount: 0,
    });
  });

  it("always shows the chosen workspace", () => {
    expect(
      summarize(
        groupWorkspaces({
          workspaces,
          recentIds: [],
          chosenId: "u2",
          showAll: false,
        }),
      ),
    ).toEqual({
      groups: [
        ["In use", ["exec", "master", "play"]],
        ["Others", ["u2"]],
      ],
      hiddenCount: 2,
    });
  });

  it("shows them all when none are in use or viewed recently", () => {
    expect(
      summarize(
        groupWorkspaces({
          workspaces: [workspace("b", "B"), workspace("a", "A")],
          recentIds: [],
          chosenId: null,
          showAll: false,
        }),
      ),
    ).toEqual({
      groups: [["Others", ["a", "b"]]],
      hiddenCount: 0,
    });
  });
});
