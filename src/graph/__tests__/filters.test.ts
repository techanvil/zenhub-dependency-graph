import { describe, expect, it } from "vitest";

import {
  edgeKey,
  isAncestorOfNode,
  removeAncestors,
  removeNonEpicIssues,
  removePipelineIssues,
  removeSelfContainedIssues,
} from "../filters";
import { deepFreeze } from "../../test/deep-freeze";

type Node = {
  id: string;
  parentIds: string[];
  pipelineName?: string;
  isNonEpicIssue?: boolean;
};

// Frozen, so a filter changing its input throws.
const graph = (nodes: Node[]): readonly Node[] => deepFreeze(nodes);

const chain = () =>
  graph([
    { id: "a", parentIds: [] },
    { id: "b", parentIds: ["a"] },
    { id: "c", parentIds: ["b", "a"] },
  ]);

const ids = (nodes: readonly Node[]) => nodes.map(({ id }) => id);
const byId = (nodes: readonly Node[], id: string) =>
  nodes.find((node) => node.id === id)!;

describe("isAncestorOfNode", () => {
  it("follows parent links transitively", () => {
    expect(isAncestorOfNode("c", "a", chain())).toBe(true);
    expect(isAncestorOfNode("a", "c", chain())).toBe(false);
  });
});

describe("removeAncestors", () => {
  it("drops parents that are already reachable through another parent", () => {
    const data = chain();
    const result = removeAncestors(data);
    expect(byId(result, "c").parentIds).toEqual(["b"]);
    expect(byId(data, "c").parentIds).toEqual(["b", "a"]);
  });

  it("keeps the given dependencies", () => {
    const data = chain();
    const result = removeAncestors(data, new Set([edgeKey("a", "c")]));
    expect(byId(result, "c").parentIds).toEqual(["b", "a"]);
  });

  it("keeps unchanged nodes by reference", () => {
    const data = chain();
    const result = removeAncestors(data);
    expect(result[0]).toBe(data[0]);
    expect(result[1]).toBe(data[1]);
    expect(result[2]).not.toBe(data[2]);
  });
});

describe("removeNonEpicIssues", () => {
  it("removes external issues and links to them", () => {
    const data = graph([
      { id: "a", parentIds: [] },
      { id: "x", parentIds: [], isNonEpicIssue: true },
      { id: "b", parentIds: ["a", "x"] },
    ]);
    const { graphData, removed } = removeNonEpicIssues(data);
    expect(ids(removed)).toEqual(["x"]);
    expect(ids(graphData)).toEqual(["a", "b"]);
    expect(graphData[0]).toBe(data[0]);
    expect(byId(graphData, "b").parentIds).toEqual(["a"]);
    expect(ids(data)).toEqual(["a", "x", "b"]);
  });

  it("returns the same graph when there's nothing to remove", () => {
    const data = chain();
    expect(removeNonEpicIssues(data)).toEqual({ graphData: data, removed: [] });
    expect(removeNonEpicIssues(data).graphData).toBe(data);
  });
});

describe("removeSelfContainedIssues", () => {
  it("removes issues with no links in either direction", () => {
    const data = graph([...chain(), { id: "lonely", parentIds: [] }]);
    const { graphData, removed } = removeSelfContainedIssues(data);
    expect(ids(removed)).toEqual(["lonely"]);
    expect(ids(graphData)).toEqual(["a", "b", "c"]);
    expect(graphData[2]).toBe(data[2]);
    expect(data).toHaveLength(4);
  });
});

describe("removePipelineIssues", () => {
  it("removes the pipeline's issues and bridges over them", () => {
    const data = graph([
      { id: "a", parentIds: [], pipelineName: "Open" },
      { id: "b", parentIds: ["a"], pipelineName: "Hidden" },
      { id: "c", parentIds: ["b"], pipelineName: "Open" },
    ]);
    const { graphData, removed } = removePipelineIssues(data, "Hidden");
    expect(ids(removed)).toEqual(["b"]);
    expect(ids(graphData)).toEqual(["a", "c"]);
    expect(graphData[0]).toBe(data[0]);
    expect(byId(graphData, "c").parentIds).toEqual(["a"]);
    expect(byId(data, "c").parentIds).toEqual(["b"]);
  });

  it("bridges over chains of hidden issues, without duplicates", () => {
    const data = graph([
      { id: "a", parentIds: [], pipelineName: "Open" },
      { id: "x", parentIds: [], pipelineName: "Open" },
      { id: "h1", parentIds: ["a"], pipelineName: "Hidden" },
      { id: "h2", parentIds: ["h1", "x"], pipelineName: "Hidden" },
      { id: "c", parentIds: ["h1", "x", "h2"], pipelineName: "Open" },
    ]);
    const { graphData } = removePipelineIssues(data, "Hidden");
    expect(byId(graphData, "c").parentIds).toEqual(["x", "a"]);
  });
});
