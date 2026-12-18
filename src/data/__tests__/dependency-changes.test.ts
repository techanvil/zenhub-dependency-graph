import { describe, expect, it, vi } from "vitest";

// The module imports the Zenhub client, which needs an endpoint and a store.
vi.mock("../../providers/zenhub/graph-data", () => ({
  createBlockage: vi.fn(),
  deleteIssueDependency: vi.fn(),
}));

import {
  applyEdgeToBaseline,
  computePendingDependencyOps,
} from "../dependency-changes";
import { deepFreeze } from "../../test/deep-freeze";

const graph = (edges: Record<string, string[]>) =>
  deepFreeze(
    Object.entries(edges).map(([id, parentIds]) => ({ id, parentIds })),
  );

describe("computePendingDependencyOps", () => {
  it("has nothing pending when the graphs match", () => {
    const g = graph({ a: [], b: ["a"] });
    expect(computePendingDependencyOps(g, g).ops).toEqual([]);
  });

  it("finds creates and deletes", () => {
    const baseline = graph({ a: [], b: ["a"], c: [], d: ["c"] });
    const current = graph({ a: [], b: [], c: ["a"], d: ["a"] });
    const { ops, creates, deletes } = computePendingDependencyOps(
      baseline,
      current,
    );
    expect(creates).toEqual([
      { sourceId: "a", targetId: "c" },
      { sourceId: "a", targetId: "d" },
    ]);
    expect(deletes).toEqual([
      { sourceId: "a", targetId: "b" },
      { sourceId: "c", targetId: "d" },
    ]);
    expect(ops).toEqual([
      { kind: "create", edge: { sourceId: "a", targetId: "c" } },
      { kind: "create", edge: { sourceId: "a", targetId: "d" } },
      { kind: "delete", edge: { sourceId: "a", targetId: "b" } },
      { kind: "delete", edge: { sourceId: "c", targetId: "d" } },
    ]);
  });

  it("pairs one create and one delete from the same source as a retarget", () => {
    const baseline = graph({ a: [], b: ["a"], c: [] });
    const current = graph({ a: [], b: [], c: ["a"] });
    expect(computePendingDependencyOps(baseline, current).ops).toEqual([
      { kind: "retarget", sourceId: "a", oldTargetId: "b", newTargetId: "c" },
    ]);
  });
});

describe("applyEdgeToBaseline", () => {
  const baseline = graph({ a: [], b: ["a"], c: [] });

  it("applies a create without changing the baseline", () => {
    const next = applyEdgeToBaseline(baseline, {
      kind: "create",
      edge: { sourceId: "b", targetId: "c" },
    });
    expect(next[2].parentIds).toEqual(["b"]);
    expect(next[0]).toBe(baseline[0]);
    expect(baseline[2].parentIds).toEqual([]);
  });

  it("applies a delete", () => {
    const next = applyEdgeToBaseline(baseline, {
      kind: "delete",
      edge: { sourceId: "a", targetId: "b" },
    });
    expect(next[1].parentIds).toEqual([]);
  });

  it("applies a retarget", () => {
    const next = applyEdgeToBaseline(baseline, {
      kind: "retarget",
      sourceId: "a",
      oldTargetId: "b",
      newTargetId: "c",
    });
    expect(next.map(({ parentIds }) => parentIds)).toEqual([[], [], ["a"]]);
  });
});
