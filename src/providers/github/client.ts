import {
  cacheExchange,
  createClient,
  fetchExchange,
  type Client,
  type DocumentInput,
  type OperationResult,
} from "urql";
import type { AnyVariables } from "@urql/core";

import { getAPIKey } from "../../store/atoms";

const DEFAULT_ENDPOINT_URL = "https://api.github.com/graphql";

let client: Client | undefined;

/**
 * Clears the cached responses. They're only kept in memory, by urql's
 * document cache, which also drops those with issues a mutation changes.
 */
export async function clearCache() {
  client = undefined;
}

/** The client, made when first needed. */
export function getClient() {
  client ??= createClient({
    url: import.meta.env.VITE_GITHUB_ENDPOINT_URL || DEFAULT_ENDPOINT_URL,
    exchanges: [cacheExchange, fetchExchange],
    fetchOptions: () => {
      const token = getAPIKey("github");

      return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
    },
  });

  return client;
}

interface QueryOptions {
  /**
   * Whether to give what data there is despite errors, e.g. for `nodes`,
   * where GitHub gives an error for each id it can't find.
   */
  allowPartialData?: boolean;
}

/** The result's data, or its error thrown, unless aborted first. */
async function getData<Data>(
  result: Promise<OperationResult<Data, AnyVariables>>,
  signal: AbortSignal,
  { allowPartialData = false }: QueryOptions = {},
): Promise<Data> {
  signal.throwIfAborted();

  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });

  const { data, error } = await Promise.race([result, aborted]);

  if (error && !(allowPartialData && data)) {
    throw error;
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
  options?: QueryOptions,
): Promise<Data> {
  return getData(
    getClient().query(query, variables).toPromise(),
    signal,
    options,
  );
}

export function executeMutation<Data, Variables extends AnyVariables>(
  mutation: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<Data> {
  return getData(getClient().mutation(mutation, variables).toPromise(), signal);
}
