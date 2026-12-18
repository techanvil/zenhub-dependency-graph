import {
  cacheExchange,
  createClient,
  fetchExchange,
  type Client,
  type CombinedError,
  type DocumentInput,
  type OperationResult,
} from "urql";
import type { AnyVariables } from "@urql/core";

import { getAPIKey } from "../../store/atoms";

const DEFAULT_ENDPOINT_URL = "https://api.github.com/graphql";

/** The client, and the token it was made with. */
let current: { client: Client; token: string } | undefined;

/**
 * Clears the cached responses. They're only kept in memory, by urql's
 * document cache, which also drops those with issues a mutation changes.
 */
export async function clearCache() {
  current = undefined;
}

/**
 * The client, made when first needed, and again when the token changes, as
 * what's cached was fetched with the token before, which could see other
 * things, or be another user's.
 */
export function getClient() {
  const token = getAPIKey("github") ?? "";

  if (current?.token !== token) {
    current = {
      token,
      client: createClient({
        url: import.meta.env.VITE_GITHUB_ENDPOINT_URL || DEFAULT_ENDPOINT_URL,
        exchanges: [cacheExchange, fetchExchange],
        fetchOptions: token
          ? { headers: { Authorization: `Bearer ${token}` } }
          : {},
      }),
    };
  }

  return current.client;
}

// The errors GitHub gives, alongside the rest of the data, for what isn't
// there or the token can't read, e.g. a deleted issue, a private repository,
// or an organisation's project when the token isn't authorised for its SSO.
const MISSING_DATA_ERROR_TYPES = new Set(["NOT_FOUND", "FORBIDDEN"]);

function getErrorType(error: CombinedError["graphQLErrors"][number]) {
  // GitHub gives the type beside the message, which urql keeps as the error
  // itself, or as its original error.
  const { type } = { ...(error.originalError as object), ...error } as {
    type?: unknown;
  };

  return typeof type === "string" ? type : undefined;
}

/**
 * Whether the errors are only for data that's missing, so the rest of the
 * data can still be used.
 */
export function isMissingDataError(error: CombinedError) {
  return (
    !error.networkError &&
    !!error.graphQLErrors.length &&
    error.graphQLErrors.every((graphQLError) => {
      const type = getErrorType(graphQLError);
      return !!type && MISSING_DATA_ERROR_TYPES.has(type);
    })
  );
}

/**
 * The result's data, or its error thrown, unless aborted first. With
 * `allowMissingData`, the data is given despite errors for data that's
 * missing (see `isMissingDataError`), which is what the token can't read
 * left out.
 */
async function getData<Data>(
  result: Promise<OperationResult<Data, AnyVariables>>,
  signal: AbortSignal,
  allowMissingData: boolean,
): Promise<Data> {
  signal.throwIfAborted();

  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });

  const { data, error } = await Promise.race([result, aborted]);

  if (error) {
    if (!(allowMissingData && data && isMissingDataError(error))) {
      throw error;
    }

    console.warn("Some data from GitHub is missing", error.graphQLErrors);
  }

  if (!data) {
    throw new Error("No data from GitHub");
  }

  return data;
}

export function executeQuery<Data, Variables extends AnyVariables>(
  query: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<Data> {
  return getData(getClient().query(query, variables).toPromise(), signal, true);
}

// A mutation's errors are never ignored, as a refused change would seem done.
export function executeMutation<Data, Variables extends AnyVariables>(
  mutation: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<Data> {
  return getData(
    getClient().mutation(mutation, variables).toPromise(),
    signal,
    false,
  );
}
