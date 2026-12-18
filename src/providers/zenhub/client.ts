import {
  createClient,
  fetchExchange,
  type Client,
  type DocumentInput,
  type OperationResult,
} from "urql";
import type { AnyVariables } from "@urql/core";
import { authExchange } from "@urql/exchange-auth";
import { cacheExchange } from "@urql/exchange-graphcache";
import { pipe, subscribe } from "wonka";

import { getAPIKey } from "../../store/atoms";
import { makeDefaultStorage } from "./cache-exchange-storage";

function getEndpointUrl() {
  const endpointUrl =
    import.meta.env.VITE_ZENHUB_ENDPOINT_URL ||
    process.env.NEXT_PUBLIC_ZENHUB_ENDPOINT_URL;

  if (!endpointUrl) {
    throw new Error("Zenhub endpoint URL is required");
  }

  return endpointUrl;
}

let storage: ReturnType<typeof makeDefaultStorage> | undefined;
let client: Client | undefined;

function getStorage() {
  storage ??= makeDefaultStorage({
    idbName: "graphcache-store", // Unique name for the database
    maxAge: 60, // Data expiration in minutes.
  });
  return storage;
}

export async function clearCache() {
  await getStorage().clear();
}

/** The client, made when first needed, as it needs the endpoint URL. */
export function getClient() {
  client ??= createClient({
    url: getEndpointUrl(),
    exchanges: [
      authExchange(async (utils) => {
        return {
          addAuthToOperation(operation) {
            const zenhubAPIKey = getAPIKey("zenhub");

            if (!zenhubAPIKey) {
              console.warn("No Zenhub API key");
              return operation;
            }

            return utils.appendHeaders(operation, {
              Authorization: `Bearer ${zenhubAPIKey}`,
            });
          },
          didAuthError(error, operation) {
            console.log("didAuthError", { error, operation });

            return !!error;
          },
          async refreshAuth() {},
        };
      }),
      cacheExchange({
        storage: getStorage(),
        keys: {
          // Estimate doesn't have an id, this tells URQL to embed Estimate objects in their parent.
          Estimate: () => null,
        },
      }),
      fetchExchange,
    ],
  });

  return client;
}

export function executeQuery<Data, Variables extends AnyVariables>(
  query: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<OperationResult<Data, Variables>> {
  // TODO: Rewrite this to be a URQL exchange?
  return new Promise((resolve) => {
    const { unsubscribe } = pipe(
      getClient().query(query, variables),
      subscribe((result) => {
        resolve(result);
      }),
    );

    signal.addEventListener("abort", () => {
      unsubscribe();
    });
  });
}

export function executeMutation<Data, Variables extends AnyVariables>(
  mutation: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<OperationResult<Data, Variables>> {
  return new Promise((resolve) => {
    const { unsubscribe } = pipe(
      getClient().mutation(mutation, variables),
      subscribe((result) => {
        resolve(result);
      }),
    );

    signal.addEventListener("abort", () => {
      unsubscribe();
    });
  });
}
