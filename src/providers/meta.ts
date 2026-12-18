/**
 * What's known about each provider without loading its client. The store
 * uses this rather than src/providers/index.ts, which imports the providers'
 * components, which use the store.
 */
import type { ProviderId, ProviderMeta } from "./types";
import { githubMeta } from "./github/meta";
import { zenhubMeta } from "./zenhub/meta";

export const DEFAULT_PROVIDER_ID: ProviderId = "zenhub";

export const providerMetas: Readonly<Record<ProviderId, ProviderMeta>> = {
  zenhub: zenhubMeta,
  github: githubMeta,
};

export function isProviderId(id: unknown): id is ProviderId {
  return typeof id === "string" && Object.hasOwn(providerMetas, id);
}

/** The provider's meta, or the default provider's for an unknown id. */
export function getProviderMeta(id: string): ProviderMeta {
  return providerMetas[isProviderId(id) ? id : DEFAULT_PROVIDER_ID];
}
