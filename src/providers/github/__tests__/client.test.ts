import { describe, expect, it, vi } from "vitest";
import { CombinedError } from "urql";

const { getAPIKey } = vi.hoisted(() => ({ getAPIKey: vi.fn(() => "token") }));

// The client uses the store, which needs a browser.
vi.mock("../../../store/atoms", () => ({ getAPIKey }));

import { clearCache, getClient, isMissingDataError } from "../client";

describe("getClient", () => {
  it("is made again, without what was cached, when the token changes", async () => {
    await clearCache();
    getAPIKey.mockReturnValue("token");
    const client = getClient();

    expect(getClient()).toBe(client);

    getAPIKey.mockReturnValue("other token");
    const otherClient = getClient();

    expect(otherClient).not.toBe(client);
    expect(getClient()).toBe(otherClient);
  });

  it("is made again once the cache is cleared", async () => {
    const client = getClient();
    await clearCache();

    expect(getClient()).not.toBe(client);
  });
});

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
