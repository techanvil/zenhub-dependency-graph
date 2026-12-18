import { describe, expect, it } from "vitest";

import {
  formatIssueRef,
  formatProjectRef,
  getDisplayId,
  parseIssueRef,
  parseProjectRef,
} from "../scope";

describe("parseProjectRef", () => {
  it("reads owner/number", () => {
    expect(parseProjectRef(" octo-org/12 ")).toEqual({
      owner: "octo-org",
      number: 12,
    });
  });

  it("reads organisation and user project URLs", () => {
    expect(
      parseProjectRef("https://github.com/orgs/octo-org/projects/3/views/1"),
    ).toEqual({ owner: "octo-org", number: 3 });
    expect(parseProjectRef("github.com/users/octocat/projects/7")).toEqual({
      owner: "octocat",
      number: 7,
    });
  });

  it("rejects anything else", () => {
    expect(parseProjectRef("octo-org")).toBeNull();
    expect(parseProjectRef("octo-org/repo#1")).toBeNull();
    expect(parseProjectRef("")).toBeNull();
  });

  it("round-trips with formatProjectRef", () => {
    const ref = { owner: "octo-org", number: 4 };
    expect(parseProjectRef(formatProjectRef(ref))).toEqual(ref);
  });
});

describe("parseIssueRef", () => {
  it("reads owner/repo#number", () => {
    expect(parseIssueRef("octo-org/hello.world#42")).toEqual({
      owner: "octo-org",
      repo: "hello.world",
      number: 42,
    });
  });

  it("reads issue URLs", () => {
    expect(
      parseIssueRef("https://github.com/octo-org/app/issues/5#issuecomment-1"),
    ).toEqual({ owner: "octo-org", repo: "app", number: 5 });
  });

  it("reads repo#number with a default owner only", () => {
    expect(parseIssueRef("app#5", "octo-org")).toEqual({
      owner: "octo-org",
      repo: "app",
      number: 5,
    });
    expect(parseIssueRef("app#5")).toBeNull();
  });

  it("rejects anything else", () => {
    expect(parseIssueRef("#5", "octo-org")).toBeNull();
    expect(parseIssueRef("5", "octo-org")).toBeNull();
    expect(parseIssueRef("https://github.com/octo-org/app/pull/5")).toBeNull();
  });

  it("round-trips with formatIssueRef", () => {
    const ref = { owner: "octo-org", repo: "app", number: 9 };
    expect(parseIssueRef(formatIssueRef(ref))).toEqual(ref);
  });
});

describe("getDisplayId", () => {
  const root = { owner: "octo-org", repo: "app" };

  it("shows the number alone for the root issue's repository", () => {
    expect(
      getDisplayId({ owner: "octo-org", repo: "app", number: 1 }, root),
    ).toBe("1");
  });

  it("adds the repository, and owner, when they differ", () => {
    expect(
      getDisplayId({ owner: "octo-org", repo: "api", number: 2 }, root),
    ).toBe("api#2");
    expect(getDisplayId({ owner: "other", repo: "app", number: 3 }, root)).toBe(
      "other/app#3",
    );
  });
});
