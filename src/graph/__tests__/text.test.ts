import { describe, expect, it } from "vitest";

import { truncate, wrapLines } from "../text";

// One unit per character.
const measure = (text: string) => text.length;

describe("truncate", () => {
  it("leaves text that fits alone", () => {
    expect(truncate("short", 10, measure)).toBe("short");
  });

  it("shortens text with an ellipsis until it fits", () => {
    expect(truncate("a long title", 6, measure)).toBe("a lon\u2026");
  });
});

describe("wrapLines", () => {
  it("wraps words greedily", () => {
    expect(wrapLines("one two three four", 9, 3, measure)).toEqual([
      "one two",
      "three",
      "four",
    ]);
  });

  it("truncates the last line when it runs out of lines", () => {
    expect(wrapLines("one two three four five", 9, 2, measure)).toEqual([
      "one two",
      "three fo\u2026",
    ]);
  });

  it("ignores extra whitespace", () => {
    expect(wrapLines("  one   two ", 20, 3, measure)).toEqual(["one two"]);
  });
});
