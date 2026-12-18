import {
  createClient,
  fetchExchange,
  type Client,
  type DocumentInput,
  type OperationResult,
} from "urql";
import type { AnyVariables, OperationContext } from "@urql/core";
import { authExchange } from "@urql/exchange-auth";
import { cacheExchange, type Cache } from "@urql/exchange-graphcache";
import { pipe, subscribe, take } from "wonka";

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

// How long queries wait for the cache to be read from IndexedDB, at most, so
// that a slow or stuck database can't hold them up for long.
const HYDRATION_TIMEOUT_MS = 3000;

let markHydrated: () => void = () => {};

// graphcache doesn't hold queries back while it reads the stored cache, so
// any sent before it has finished miss the cache and go to the network: the
// first queries after a page load, which are the ones the cache is for.
const hydrated = new Promise<void>((resolve) => {
  markHydrated = resolve;
});

let hydratedOrTimedOut: Promise<void> | undefined;

function getStorage() {
  storage ??= makeDefaultStorage({
    idbName: "graphcache-store", // Unique name for the database
    maxAge: 60, // Data expiration in minutes.
    onCacheHydrated: () => markHydrated(),
  });
  return storage;
}

/** Resolves once the stored cache has been read, or the wait times out. */
function waitForHydration() {
  hydratedOrTimedOut ??= Promise.race([
    hydrated,
    new Promise<void>((resolve) => setTimeout(resolve, HYDRATION_TIMEOUT_MS)),
  ]);
  return hydratedOrTimedOut;
}

export async function clearCache() {
  await getStorage().clear();
}

/**
 * Forgets the issues' dependencies, so that they're fetched again when next
 * asked for, rather than read from the cache, as of before they changed.
 */
function invalidateDependencies(
  cache: Cache,
  issueIds: readonly (string | null | undefined)[],
) {
  for (const id of issueIds) {
    if (!id) continue;

    const issue = { __typename: "Issue", id };

    for (const { fieldName, arguments: args } of cache.inspectFields(issue)) {
      if (fieldName === "blockingIssues" || fieldName === "blockedIssues") {
        cache.invalidate(issue, fieldName, args ?? undefined);
      }
    }
  }
}

interface DependencyItemInput {
  id?: string;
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
          // The token is the one entered in the settings, so there's nothing
          // to refresh, and asking again would fail again. And taking an
          // error to be about auth leaves the query unanswered, as asking
          // again after refreshing never answers. So no error is taken to be
          // about auth, and a 401 is answered like any other error.
          didAuthError() {
            return false;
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
        updates: {
          Mutation: {
            createBlockage(_result, args, cache) {
              const { blocking, blocked } = (args.input ?? {}) as {
                blocking?: DependencyItemInput;
                blocked?: DependencyItemInput;
              };

              invalidateDependencies(cache, [blocking?.id, blocked?.id]);
            },
            deleteIssueDependency(result, _args, cache) {
              const { issueDependency } = (result.deleteIssueDependency ??
                {}) as {
                issueDependency?: {
                  blockingIssue?: { id?: string };
                  blockedIssue?: { id?: string };
                };
              };

              invalidateDependencies(cache, [
                issueDependency?.blockingIssue?.id,
                issueDependency?.blockedIssue?.id,
              ]);
            },
          },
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
  context?: Partial<OperationContext>,
): Promise<OperationResult<Data, Variables>> {
  const client = getClient();

  // TODO: Rewrite this to be a URQL exchange?
  return new Promise((resolve) => {
    let unsubscribe = () => {};

    signal.addEventListener("abort", () => {
      unsubscribe();
    });

    waitForHydration().then(() => {
      if (signal.aborted) return;

      // Only the first result is wanted, so stop listening then: otherwise
      // the query stays live, and graphcache fetches it again whenever what
      // it read is invalidated. It's taken even if stale, as graphcache may
      // not follow a stale result with a fresh one (as with a field that was
      // null for an error).
      ({ unsubscribe } = pipe(
        client.query(query, variables, context),
        take(1),
        subscribe((result) => {
          resolve(result);
        }),
      ));
    });
  });
}

export function executeMutation<Data, Variables extends AnyVariables>(
  mutation: DocumentInput<Data, Variables>,
  variables: Variables,
  signal: AbortSignal,
): Promise<OperationResult<Data, Variables>> {
  const client = getClient();

  return new Promise((resolve) => {
    let unsubscribe = () => {};

    signal.addEventListener("abort", () => {
      unsubscribe();
    });

    // Mutations wait until the stored cache has been read, however long that
    // takes: what they invalidate (see `invalidateDependencies`) would
    // otherwise be put back as it was stored, as reading the stored cache
    // fills in what isn't cached. The storage resolves even when IndexedDB
    // fails, so this doesn't wait forever.
    hydrated.then(() => {
      if (signal.aborted) return;

      ({ unsubscribe } = pipe(
        client.mutation(mutation, variables),
        subscribe((result) => {
          resolve(result);
        }),
      ));
    });
  });
}
