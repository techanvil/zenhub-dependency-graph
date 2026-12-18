import { describe, expect, it } from "vitest";

import {
  getArrowEndColor,
  getCombinedIterations,
  getEdgeGeometry,
  getGraphDimensions,
  getIntersection,
  getNodeColor,
  roundToGrid,
} from "../geometry";
import type { GraphNodeData } from "../types";

const dims = getGraphDimensions({
  showIssueDetails: false,
  showIssueSprints: false,
});

function node(overrides: Partial<GraphNodeData> = {}): GraphNodeData {
  return {
    id: "1",
    displayId: "1",
    parentIds: [],
    title: "",
    htmlUrl: "",
    assignees: [],
    status: "Backlog",
    ...overrides,
  };
}

describe("getIntersection", () => {
  it("hits the vertical edge for shallow directions", () => {
    expect(getIntersection(10, 1, 0, 0, 5, 5)).toEqual([5, 0.5]);
    expect(getIntersection(-10, 1, 0, 0, 5, 5)).toEqual([-5, 0.5]);
  });

  it("hits the horizontal edge for steep directions", () => {
    expect(getIntersection(1, 10, 0, 0, 5, 5)).toEqual([0.5, 5]);
    expect(getIntersection(0, -10, 2, 3, 5, 5)).toEqual([2, -2]);
  });
});

describe("roundToGrid", () => {
  it("snaps node centres to the grid", () => {
    // Node centres sit at nodeWidth/2 + n * gridWidth.
    expect(roundToGrid(45, 35, 90, 70, 46, 36)).toEqual([45, 35]);
    expect(roundToGrid(45, 35, 90, 70, 70, 60)).toEqual([90, 70]);
  });
});

describe("getGraphDimensions", () => {
  it("derives node, arrow and grid sizes from the rect size", () => {
    expect(dims).toEqual({
      rectWidth: 60,
      rectHeight: 35,
      nodeWidth: 90,
      nodeHeight: 70,
      arrowSize: 35,
      gridWidth: 45,
      gridHeight: 35,
    });
  });
});

describe("getEdgeGeometry", () => {
  it("stops a straight edge short of the target for the arrow head", () => {
    const geometry = getEdgeGeometry(
      [
        { x: 0, y: 0 },
        { x: 0, y: 100 },
      ],
      dims,
    );

    // Half the rect height plus a sixth of the arrow size above the target.
    const tipY = 100 - (35 + 35 / 3) / 2;
    expect(geometry.tip[0]).toBeCloseTo(0);
    expect(geometry.tip[1]).toBeCloseTo(tipY);
    expect(geometry.gradient).toEqual({ x1: 0, y1: 0, x2: 0, y2: tipY });
    // Pointing straight down.
    expect(geometry.arrowTransform).toBe(`translate(0, ${tipY}) rotate(180)`);
  });

  it("follows the last segment of a bent edge, without changing the points", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 50 },
      { x: 100, y: 150 },
    ];
    const copy = JSON.parse(JSON.stringify(points));

    const geometry = getEdgeGeometry(points, dims);

    expect(points).toEqual(copy);
    // The arrow comes in vertically from the bend point...
    expect(geometry.tip[0]).toBeCloseTo(100);
    expect(geometry.arrowTransform).toMatch(/rotate\(180\)$/);
    // ...while the gradient follows the straight source-target direction.
    expect(geometry.gradient.x1).toBe(0);
    expect(geometry.gradient.x2).toBeLessThan(100);
    // The path passes through the bend.
    expect(geometry.d.startsWith("M0,0")).toBe(true);
  });
});

describe("colours", () => {
  const colorMap = new Map([["2", "#123456"]]);

  it("prefers the status colour over the rainbow fallback", () => {
    expect(
      getNodeColor(node({ id: "2" }), { Backlog: "#abcdef" }, colorMap),
    ).toBe("#abcdef");
    expect(getNodeColor(node({ id: "2" }), {}, colorMap)).toBe("#123456");
  });

  it("marks edges from the root issue's issues into external issues", () => {
    expect(
      getArrowEndColor(node(), node({ isExternal: true }), {}, colorMap),
    ).toBe("tomato");
  });
});

describe("getCombinedIterations", () => {
  it("is empty for no iterations", () => {
    expect(getCombinedIterations(undefined)).toBe("");
    expect(getCombinedIterations([])).toBe("");
  });

  it("shortens names that share a first part", () => {
    expect(getCombinedIterations(["Sprint 12"])).toBe("Sprint 12");
    expect(getCombinedIterations(["Sprint 12", "Sprint 13"])).toBe(
      "Sprint 12, 13",
    );
    expect(getCombinedIterations(["Iteration 4", "Iteration 5"])).toBe(
      "Iteration 4, 5",
    );
  });

  it("lists names that don't share a first part in full", () => {
    expect(getCombinedIterations(["Sprint 12", "Iteration 5"])).toBe(
      "Sprint 12, Iteration 5",
    );
    expect(getCombinedIterations(["Backlog", "Sprint 12"])).toBe(
      "Backlog, Sprint 12",
    );
  });
});
