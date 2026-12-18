import { beforeEach, describe, expect, it, vi } from "vitest";

const executeQuery = vi.fn();

vi.mock("../client", () => ({
  executeQuery: (...args: unknown[]) => executeQuery(...args),
  executeMutation: vi.fn(),
}));

const { getOrganizationWorkspaces } = await import("../api");

const count = (totalCount: number) => ({ totalCount });

function page(ids: string[], endCursor: string | null) {
  return {
    data: {
      node: {
        id: "org",
        workspaces: {
          pageInfo: { hasNextPage: endCursor !== null, endCursor },
          nodes: ids.map((id) => ({
            id,
            name: id,
            sprints: count(0),
            releases: count(id === "a" ? 1 : 0),
            projects: count(0),
            relatedWorkspaces: count(0),
          })),
        },
      },
    },
  };
}

const failure = { data: undefined, error: new Error("rate limited") };

const signal = new AbortController().signal;
const organization = { id: "org", name: "Org" };

describe("getOrganizationWorkspaces", () => {
  beforeEach(() => {
    executeQuery.mockReset();
    // Pages that can't be had are warned about.
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("lists every page, and which workspaces are in use", async () => {
    executeQuery
      .mockResolvedValueOnce(page(["a", "b"], "c2"))
      .mockResolvedValueOnce(page(["c"], null));

    const { workspaces, isComplete } = await getOrganizationWorkspaces(
      organization,
      signal,
    );

    expect(isComplete).toBe(true);
    expect(workspaces.map(({ id, isActive }) => [id, isActive])).toEqual([
      ["a", true],
      ["b", false],
      ["c", false],
    ]);
    expect(executeQuery.mock.calls.map(([, { after }]) => after)).toEqual([
      null,
      "c2",
    ]);
  });

  it("asks again for a page that can't be had", async () => {
    executeQuery
      .mockResolvedValueOnce(page(["a"], "c1"))
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(page(["b"], null));

    const { workspaces, isComplete } = await getOrganizationWorkspaces(
      organization,
      signal,
    );

    expect(isComplete).toBe(true);
    expect(workspaces.map(({ id }) => id)).toEqual(["a", "b"]);
    // From the network, as the cache may give the failure again.
    expect(executeQuery.mock.calls[2][3]).toEqual({
      requestPolicy: "network-only",
    });
  });

  it("keeps the pages it had when one still can't be had", async () => {
    executeQuery
      .mockResolvedValueOnce(page(["a"], "c1"))
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(failure);

    const { workspaces, isComplete } = await getOrganizationWorkspaces(
      organization,
      signal,
    );

    expect(isComplete).toBe(false);
    expect(workspaces.map(({ id }) => id)).toEqual(["a"]);
    expect(executeQuery).toHaveBeenCalledTimes(3);
  });
});
