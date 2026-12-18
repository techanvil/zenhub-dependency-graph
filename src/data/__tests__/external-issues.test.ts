import { describe, expect, it, vi } from "vitest";

import { addExternalIssues, type RelatedIssue } from "../external-issues";

const issue = (
  id: string,
  blockingIds: string[] = [],
  blockedIds: string[] = [],
): RelatedIssue => ({ id, blockingIds, blockedIds });

function fetcherFor(issues: RelatedIssue[]) {
  const byId = new Map(issues.map((i) => [i.id, i]));
  return vi.fn(async (ids: readonly string[]) =>
    ids.map((id) => byId.get(id) ?? null),
  );
}

const summarise = (result: { issue: RelatedIssue; isExternal: boolean }[]) =>
  result.map(({ issue, isExternal }) => `${issue.id}${isExternal ? "*" : ""}`);

describe("addExternalIssues", () => {
  it("adds the issues blocking the root's issues, and theirs in turn", async () => {
    const root = [issue("1", ["x"]), issue("2", ["1"])];
    const fetchIssues = fetcherFor([issue("x", ["y"]), issue("y")]);

    const result = await addExternalIssues(root, fetchIssues, {
      includeBlocked: false,
    });

    expect(summarise(result)).toEqual(["1", "2", "x*", "y*"]);
    expect(fetchIssues.mock.calls).toEqual([[["x"]], [["y"]]]);
  });

  it("only adds blocked issues when asked to", async () => {
    const root = [issue("1", [], ["b"])];
    const fetchIssues = fetcherFor([issue("b", ["1"], ["c"]), issue("c")]);

    expect(
      summarise(
        await addExternalIssues(root, fetchIssues, { includeBlocked: false }),
      ),
    ).toEqual(["1"]);
    expect(fetchIssues).not.toHaveBeenCalled();

    expect(
      summarise(
        await addExternalIssues(root, fetchIssues, { includeBlocked: true }),
      ),
    ).toEqual(["1", "b*", "c*"]);
  });

  it("asks for each issue once, even if it can't be fetched", async () => {
    const root = [issue("1", ["x", "gone"]), issue("2", ["x"])];
    const fetchIssues = fetcherFor([issue("x", ["gone", "1"])]);

    const result = await addExternalIssues(root, fetchIssues, {
      includeBlocked: false,
    });

    expect(summarise(result)).toEqual(["1", "2", "x*"]);
    expect(fetchIssues.mock.calls).toEqual([[["x", "gone"]]]);
  });
});
