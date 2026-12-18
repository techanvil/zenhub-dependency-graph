import { describe, expect, it, vi } from "vitest";

import {
  applyEdgeToBaseline,
  applyPendingDependencyOps,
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

describe("applyPendingDependencyOps", () => {
  type Node = { readonly id: string; readonly parentIds: readonly string[] };

  function fakeWriter({ failOn }: { failOn?: string } = {}) {
    const calls: string[] = [];
    const record = (kind: string) => async (blocking: Node, blocked: Node) => {
      const call = `${kind} ${blocking.id}->${blocked.id}`;
      calls.push(call);
      if (call === failOn) {
        throw new Error(`Failed: ${call}`);
      }
    };
    return {
      calls,
      writer: {
        addDependency: vi.fn(record("add")),
        removeDependency: vi.fn(record("remove")),
      },
    };
  }

  async function apply(
    baseline: readonly Node[],
    current: readonly Node[],
    writer: ReturnType<typeof fakeWriter>["writer"],
  ) {
    const { ops } = computePendingDependencyOps(baseline, current);
    return applyPendingDependencyOps({ baseline, current, ops, writer });
  }

  it("applies creates and deletes, giving the nodes to the writer", async () => {
    const baseline = graph({ a: [], b: ["a"], c: [], d: ["c"] });
    const current = graph({ a: [], b: [], c: ["a"], d: ["a"] });
    const { calls, writer } = fakeWriter();

    const result = await apply(baseline, current, writer);

    expect(calls).toEqual([
      "add a->c",
      "add a->d",
      "remove a->b",
      "remove c->d",
    ]);
    expect(writer.addDependency.mock.calls[0][0]).toBe(current[0]);
    expect(result.appliedCount).toBe(4);
    expect(result.totalCount).toBe(4);
    expect(result.nextBaseline.map(({ parentIds }) => parentIds)).toEqual(
      current.map(({ parentIds }) => parentIds),
    );
  });

  it("applies a retarget by adding, then removing", async () => {
    const baseline = graph({ a: [], b: ["a"], c: [] });
    const current = graph({ a: [], b: [], c: ["a"] });
    const { calls, writer } = fakeWriter();

    await apply(baseline, current, writer);

    expect(calls).toEqual(["add a->c", "remove a->b"]);
  });

  it("undoes a retarget's add when its remove fails", async () => {
    const baseline = graph({ a: [], b: ["a"], c: [] });
    const current = graph({ a: [], b: [], c: ["a"] });
    const { calls, writer } = fakeWriter({ failOn: "remove a->b" });

    await expect(apply(baseline, current, writer)).rejects.toMatchObject({
      message: "Failed: remove a->b",
      appliedCount: 0,
      nextBaseline: baseline,
    });
    expect(calls).toEqual(["add a->c", "remove a->b", "remove a->c"]);
  });

  it("stops at the first failure, with the baseline as far as it got", async () => {
    const baseline = graph({ a: [], b: [], c: [] });
    const current = graph({ a: [], b: ["a"], c: ["b"] });
    const { calls, writer } = fakeWriter({ failOn: "add b->c" });

    await expect(apply(baseline, current, writer)).rejects.toMatchObject({
      appliedCount: 1,
      totalCount: 2,
      nextBaseline: [
        { id: "a", parentIds: [] },
        { id: "b", parentIds: ["a"] },
        { id: "c", parentIds: [] },
      ],
    });
    expect(calls).toEqual(["add a->b", "add b->c"]);
  });

  it("fails for an issue that isn't in the graph", async () => {
    const baseline = graph({ a: [] });
    const current = graph({ a: [] });
    const { writer } = fakeWriter();

    await expect(
      applyPendingDependencyOps({
        baseline,
        current,
        ops: [{ kind: "create", edge: { sourceId: "a", targetId: "z" } }],
        writer,
      }),
    ).rejects.toThrow("Issue z isn't in the graph");
  });
});
