import { describe, expect, it } from "vitest";

import { filterGraphData, replayPendingEdges } from "../filter-graph-data";
import type { GraphData, GraphNodeData } from "../../graph/types";
import { deepFreeze } from "../../test/deep-freeze";

const node = (
  id: string,
  parentIds: string[] = [],
  extra: Partial<GraphNodeData> = {},
): GraphNodeData => ({
  id,
  displayId: id,
  parentIds,
  title: `Issue ${id}`,
  htmlUrl: `https://example.com/${id}`,
  assignees: [],
  status: "Open",
  ...extra,
});

const parentsOf = (data: GraphData, id: string) =>
  data.find((n) => n.id === id)?.parentIds;

const noFilters = { showNonEpicIssues: true, showSelfContainedIssues: true };

describe("filterGraphData", () => {
  it("chains the filters and reports what each removed", () => {
    const fetched = deepFreeze([
      node("a"),
      node("b", ["a", "x"]),
      node("x", [], { isExternal: true }),
      node("lonely"),
      node("h", ["b"], { status: "Done" }),
      node("c", ["h"]),
    ]);

    const result = filterGraphData(
      fetched,
      { showNonEpicIssues: false, showSelfContainedIssues: false },
      { Done: true },
      null,
    );

    expect(result.externalIssues?.map(({ id }) => id)).toEqual(["x"]);
    expect(result.selfContainedIssues?.map(({ id }) => id)).toEqual(["lonely"]);
    expect(result.hiddenIssues.map(({ id }) => id)).toEqual(["h"]);
    expect(result.baseline.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    expect(parentsOf(result.baseline, "b")).toEqual(["a"]);
    expect(parentsOf(result.baseline, "c")).toEqual(["b"]);
    expect(result.current).toBe(result.baseline);
    expect(result.droppedEdits).toEqual([]);
  });

  it("returns a new baseline even when no filter changes anything", () => {
    const fetched = deepFreeze([node("a"), node("b", ["a"])]);
    const result = filterGraphData(fetched, noFilters, {}, null);
    expect(result.baseline).not.toBe(fetched);
    expect(result.baseline).toEqual(fetched);
    expect(result.externalIssues).toBeUndefined();
  });

  it("makes pending edits again on the current graph only", () => {
    const fetched = deepFreeze([node("a"), node("b", ["a"]), node("c")]);
    const result = filterGraphData(
      fetched,
      noFilters,
      {},
      {
        creates: [{ sourceId: "b", targetId: "c" }],
        deletes: [{ sourceId: "a", targetId: "b" }],
      },
    );
    expect(parentsOf(result.baseline, "b")).toEqual(["a"]);
    expect(parentsOf(result.baseline, "c")).toEqual([]);
    expect(parentsOf(result.current, "b")).toEqual([]);
    expect(parentsOf(result.current, "c")).toEqual(["b"]);
  });
});

describe("replayPendingEdges", () => {
  it("drops edits involving issues that aren't shown", () => {
    const data = deepFreeze([node("a"), node("b", ["a"])]);
    const { graphData, dropped } = replayPendingEdges(data, {
      creates: [{ sourceId: "a", targetId: "gone" }],
      deletes: [{ sourceId: "gone", targetId: "b" }],
    });
    expect(graphData).toBe(data);
    expect(dropped).toEqual([
      { kind: "delete", sourceId: "gone", targetId: "b", reason: "hidden" },
      { kind: "create", sourceId: "a", targetId: "gone", reason: "hidden" },
    ]);
  });

  it("drops creates that would make a cycle", () => {
    const data = deepFreeze([node("a"), node("b", ["a"])]);
    const { graphData, dropped } = replayPendingEdges(data, {
      creates: [{ sourceId: "b", targetId: "a" }],
      deletes: [],
    });
    expect(graphData).toBe(data);
    expect(dropped).toEqual([
      { kind: "create", sourceId: "b", targetId: "a", reason: "cycle" },
    ]);
  });

  it("makes deletes first, so they can break what would be a cycle", () => {
    const data = deepFreeze([node("a"), node("b", ["a"])]);
    const { graphData, dropped } = replayPendingEdges(data, {
      creates: [{ sourceId: "b", targetId: "a" }],
      deletes: [{ sourceId: "a", targetId: "b" }],
    });
    expect(dropped).toEqual([]);
    expect(parentsOf(graphData, "a")).toEqual(["b"]);
    expect(parentsOf(graphData, "b")).toEqual([]);
  });

  it("skips creates that are already there", () => {
    const data = deepFreeze([node("a"), node("b", ["a"])]);
    const { graphData, dropped } = replayPendingEdges(data, {
      creates: [{ sourceId: "a", targetId: "b" }],
      deletes: [],
    });
    expect(graphData).toBe(data);
    expect(dropped).toEqual([]);
  });
});
