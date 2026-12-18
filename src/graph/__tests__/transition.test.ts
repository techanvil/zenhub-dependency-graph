import { describe, expect, it } from "vitest";

import { getNodeDepths, planEnter, planExit } from "../transition";

// 1 and 2 block 3, which blocks 4; 1 also blocks 4 directly. 5 stands alone.
const ids = ["1", "2", "3", "4", "5"];
const links = [
  { sourceId: "1", targetId: "3" },
  { sourceId: "2", targetId: "3" },
  { sourceId: "3", targetId: "4" },
  { sourceId: "1", targetId: "4" },
];

describe("getNodeDepths", () => {
  it("gives each issue the length of its longest chain of blockers", () => {
    expect(Object.fromEntries(getNodeDepths(ids, links))).toEqual({
      1: 0,
      2: 0,
      3: 1,
      4: 2,
      5: 0,
    });
  });

  it("doesn't hang on a cycle", () => {
    const depths = getNodeDepths(
      ["a", "b"],
      [
        { sourceId: "a", targetId: "b" },
        { sourceId: "b", targetId: "a" },
      ],
    );
    expect(depths.size).toBe(2);
  });
});

describe("planEnter", () => {
  const plan = planEnter(ids, links, 100);
  const node = (id: string) => plan.nodes.get(id)!;

  it("brings layers in from the top, after the start", () => {
    expect(node("1").delay).toBe(100);
    expect(node("5").delay).toBe(100);
    expect(node("3").delay).toBeGreaterThan(node("1").delay);
    expect(node("4").delay).toBeGreaterThan(node("3").delay);
  });

  it("draws each edge from its source to its target, then lands the arrow", () => {
    const edge = plan.edges.get("3--4")!;
    const arrow = plan.arrows.get("3--4")!;
    expect(edge.delay).toBeGreaterThan(node("3").delay);
    expect(edge.delay + edge.duration).toBeGreaterThan(node("4").delay);
    expect(arrow.delay).toBeLessThan(edge.delay + edge.duration);
    expect(arrow.delay + arrow.duration).toBeGreaterThan(
      edge.delay + edge.duration,
    );
  });

  it("ends when the last animation does, within about half a second", () => {
    const ends = [
      ...plan.nodes.values(),
      ...plan.edges.values(),
      ...plan.arrows.values(),
    ].map(({ delay, duration }) => delay + duration);
    expect(plan.endMs).toBe(Math.max(...ends));
    expect(plan.endMs - 100).toBeLessThanOrEqual(600);
  });

  it("keeps long chains within the same time", () => {
    const chain = Array.from({ length: 30 }, (_, i) => String(i));
    const chainLinks = chain
      .slice(1)
      .map((id, i) => ({ sourceId: chain[i], targetId: id }));
    expect(planEnter(chain, chainLinks).endMs).toBeLessThanOrEqual(700);
  });
});

describe("planExit", () => {
  const plan = planExit(ids, links);
  const node = (id: string) => plan.nodes.get(id)!;

  it("takes the deepest issues away first", () => {
    expect(node("4").delay).toBe(0);
    expect(node("3").delay).toBeGreaterThan(node("4").delay);
    expect(node("1").delay).toBeGreaterThan(node("3").delay);
  });

  it("retracts each edge from its target as it goes, back to its source", () => {
    const edge = plan.edges.get("3--4")!;
    expect(edge.delay).toBe(node("4").delay);
    expect(edge.delay + edge.duration).toBeGreaterThan(node("3").delay);
  });

  it("is over within 300ms", () => {
    expect(plan.endMs).toBeLessThanOrEqual(300);
  });
});
