import { describe, expect, it } from "vitest";

import {
  edgeKey,
  isAncestorOfNode,
  removeAncestors,
  removeNonEpicIssues,
  removePipelineIssues,
  removeSelfContainedIssues,
} from "../filters";

type Node = {
  id: string;
  parentIds: string[];
  pipelineName?: string;
  isNonEpicIssue?: boolean;
};

const chain = (): Node[] => [
  { id: "a", parentIds: [] },
  { id: "b", parentIds: ["a"] },
  { id: "c", parentIds: ["b", "a"] },
];

describe("isAncestorOfNode", () => {
  it("follows parent links transitively", () => {
    expect(isAncestorOfNode("c", "a", chain())).toBe(true);
    expect(isAncestorOfNode("a", "c", chain())).toBe(false);
  });
});

describe("removeAncestors", () => {
  it("drops parents that are already reachable through another parent", () => {
    const data = chain();
    removeAncestors(data);
    expect(data.find(({ id }) => id === "c")!.parentIds).toEqual(["b"]);
  });

  it("keeps the given dependencies", () => {
    const data = chain();
    removeAncestors(data, new Set([edgeKey("a", "c")]));
    expect(data.find(({ id }) => id === "c")!.parentIds).toEqual(["b", "a"]);
  });
});

describe("removeNonEpicIssues", () => {
  it("removes external issues and links to them", () => {
    const data: Node[] = [
      { id: "a", parentIds: [] },
      { id: "x", parentIds: [], isNonEpicIssue: true },
      { id: "b", parentIds: ["a", "x"] },
    ];
    const removed = removeNonEpicIssues(data);
    expect(removed.map(({ id }) => id)).toEqual(["x"]);
    expect(data.map(({ id }) => id)).toEqual(["a", "b"]);
    expect(data[1].parentIds).toEqual(["a"]);
  });
});

describe("removeSelfContainedIssues", () => {
  it("removes issues with no links in either direction", () => {
    const data: Node[] = [...chain(), { id: "lonely", parentIds: [] }];
    const removed = removeSelfContainedIssues(data);
    expect(removed.map(({ id }) => id)).toEqual(["lonely"]);
    expect(data).toHaveLength(3);
  });
});

describe("removePipelineIssues", () => {
  it("removes the pipeline's issues and bridges over them", () => {
    const data: Node[] = [
      { id: "a", parentIds: [], pipelineName: "Open" },
      { id: "b", parentIds: ["a"], pipelineName: "Hidden" },
      { id: "c", parentIds: ["b"], pipelineName: "Open" },
    ];
    const removed = removePipelineIssues(data, "Hidden");
    expect(removed.map(({ id }) => id)).toEqual(["b"]);
    expect(data.find(({ id }) => id === "c")!.parentIds).toEqual(["a"]);
  });
});
