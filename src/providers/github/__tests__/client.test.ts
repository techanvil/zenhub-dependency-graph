import { describe, expect, it, vi } from "vitest";
import { CombinedError } from "urql";

// The client uses the store, which needs a browser.
vi.mock("../../../store/atoms", () => ({ getAPIKey: () => "token" }));

import { isMissingDataError } from "../client";

/** An error as GitHub gives it, with its type beside the message. */
const githubError = (type: string) => ({
  type,
  message: `${type} error`,
  path: ["nodes", 0],
});

describe("isMissingDataError", () => {
  it("is for errors for what's not there, or can't be read", () => {
    expect(
      isMissingDataError(
        new CombinedError({
          graphQLErrors: [githubError("NOT_FOUND"), githubError("FORBIDDEN")],
        }),
      ),
    ).toBe(true);
  });

  it("finds the type when the error has extensions too", () => {
    expect(
      isMissingDataError(
        new CombinedError({
          graphQLErrors: [{ ...githubError("FORBIDDEN"), extensions: {} }],
        }),
      ),
    ).toBe(true);
  });

  it("isn't for any other error among them", () => {
    expect(
      isMissingDataError(
        new CombinedError({
          graphQLErrors: [
            githubError("NOT_FOUND"),
            githubError("MAX_NODE_LIMIT_EXCEEDED"),
          ],
        }),
      ),
    ).toBe(false);
    expect(
      isMissingDataError(
        new CombinedError({ graphQLErrors: [{ message: "No type" }] }),
      ),
    ).toBe(false);
  });

  it("isn't for network errors", () => {
    expect(
      isMissingDataError(
        new CombinedError({ networkError: new Error("Offline") }),
      ),
    ).toBe(false);
  });
});
