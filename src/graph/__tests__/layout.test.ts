import { describe, expect, it } from "vitest";

import { applyDragOffset, computeLayout } from "../layout";
import type { GraphNodeData } from "../types";

const settings = {
  snapToGrid: true,
  showIssueDetails: false,
  showIssueSprints: false,
};

function issue(id: string, parentIds: string[] = []): GraphNodeData {
  return {
    id,
    displayId: id,
    parentIds,
    title: `Issue ${id}`,
    htmlUrl: `https://example.com/${id}`,
    assignees: [],
    status: "Backlog",
  };
}

const data = () => [issue("1"), issue("2", ["1"]), issue("3", ["1"])];

describe("computeLayout", () => {
  it("lays out every node and edge, without mutating its input", () => {
    const input = data();
    const before = JSON.parse(JSON.stringify(input));

    const layout = computeLayout(input, settings);

    expect(input).toEqual(before);
    expect(layout.nodes.map(({ id }) => id).sort()).toEqual(["1", "2", "3"]);
    expect(layout.links).toHaveLength(2);
    expect(layout.width).toBeGreaterThan(0);
    expect(layout.height).toBeGreaterThan(0);
    expect(layout.colorMap.size).toBe(3);

    // The parent sits above its children.
    const { nodesById } = layout;
    expect(nodesById.get("1")!.y).toBeLessThan(nodesById.get("2")!.y);
  });

  it("returns an empty layout for no data", () => {
    const layout = computeLayout([], settings);
    expect(layout.nodes).toEqual([]);
    expect(layout.width).toBe(0);
  });

  it("applies overrides, snapped to the grid, and straightens every edge", () => {
    const layout = computeLayout(data(), settings, {
      "2": { x: 300, y: 300 },
    });

    // nodeWidth 90 / grid 45, nodeHeight 70 / grid 35.
    expect(layout.nodesById.get("2")).toMatchObject({ x: 315, y: 315 });
    layout.links.forEach(({ points }) => expect(points).toHaveLength(2));
    const link = layout.links.find(({ targetId }) => targetId === "2")!;
    expect(link.points[1]).toEqual({ x: 315, y: 315 });
  });

  it("leaves overrides as they are when snap to grid is off", () => {
    const layout = computeLayout(
      data(),
      { ...settings, snapToGrid: false },
      { "2": { x: 300, y: 300 } },
    );
    expect(layout.nodesById.get("2")).toMatchObject({ x: 300, y: 300 });
  });

  it("fades nodes that sit on top of each other", () => {
    const layout = computeLayout(data(), settings, {
      "2": { x: 450, y: 455 },
      "3": { x: 450, y: 455 },
    });
    expect(layout.overlapOpacities).toEqual({ "2": 0.5, "3": 0.5 });
  });
});

describe("applyDragOffset", () => {
  it("moves dragged nodes and straightens only their edges", () => {
    const layout = computeLayout(data(), settings);
    const dragged = applyDragOffset(layout, {
      ids: new Set(["2"]),
      dx: 10,
      dy: 20,
    });

    const before = layout.nodesById.get("2")!;
    expect(dragged.nodesById.get("2")).toMatchObject({
      x: before.x + 10,
      y: before.y + 20,
    });
    expect(dragged.nodesById.get("3")).toBe(layout.nodesById.get("3"));

    const movedLink = dragged.links.find(({ targetId }) => targetId === "2")!;
    expect(movedLink.points).toHaveLength(2);
    expect(movedLink.points[1]).toEqual({ x: before.x + 10, y: before.y + 20 });

    const otherLink = dragged.links.find(({ targetId }) => targetId === "3")!;
    expect(otherLink).toBe(
      layout.links.find(({ targetId }) => targetId === "3"),
    );
  });

  it("returns the same layout when nothing is being dragged", () => {
    const layout = computeLayout(data(), settings);
    expect(applyDragOffset(layout, null)).toBe(layout);
  });
});
