import { describe, expect, it } from "vitest";

import { addDependency, removeDependency } from "../graph-edits";
import { deepFreeze } from "../../test/deep-freeze";

const graph = () =>
  deepFreeze([
    { id: "a", parentIds: [] as string[] },
    { id: "b", parentIds: ["a"] },
    { id: "c", parentIds: [] as string[] },
  ]);

describe("addDependency", () => {
  it("adds the source to the target's parents, replacing only the target", () => {
    const data = graph();
    const result = addDependency(data, "b", "c");
    expect(result[2].parentIds).toEqual(["b"]);
    expect(result[0]).toBe(data[0]);
    expect(result[1]).toBe(data[1]);
    expect(data[2].parentIds).toEqual([]);
  });

  it("returns the same graph if the dependency is already there", () => {
    const data = graph();
    expect(addDependency(data, "a", "b")).toBe(data);
  });

  it("returns the same graph if the target isn't in it", () => {
    const data = graph();
    expect(addDependency(data, "a", "z")).toBe(data);
  });
});

describe("removeDependency", () => {
  it("removes the source from the target's parents", () => {
    const data = graph();
    const result = removeDependency(data, "a", "b");
    expect(result[1].parentIds).toEqual([]);
    expect(data[1].parentIds).toEqual(["a"]);
  });

  it("returns the same graph if there's no such dependency", () => {
    const data = graph();
    expect(removeDependency(data, "c", "b")).toBe(data);
  });

  it("composes with addDependency to retarget", () => {
    const data = graph();
    const result = addDependency(removeDependency(data, "a", "b"), "a", "c");
    expect(result.map(({ parentIds }) => parentIds)).toEqual([[], [], ["a"]]);
  });
});
