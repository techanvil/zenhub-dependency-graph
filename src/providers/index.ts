import { useAtomValue } from "jotai";

import { providerIdAtom } from "../store/atoms";
import type { Provider, ProviderId } from "./types";
import { zenhubProvider } from "./zenhub";

export const providers: Readonly<Record<ProviderId, Provider>> = {
  zenhub: zenhubProvider,
};

/** The provider issues are graphed from. */
export function useProvider(): Provider {
  return providers[useAtomValue(providerIdAtom)];
}
