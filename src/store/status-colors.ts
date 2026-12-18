import { atom } from "jotai";

import {
  getDefaultStatusColors,
  getLegendStatuses,
} from "../data/status-colors";
import type { StatusColors } from "../graph/types";
import {
  containerStatusesAtom,
  graphStatusesAtom,
  providerMetaAtom,
  statusColorOverridesAtom,
} from "./atoms";

/** The statuses shown in the legend. */
export const legendStatusesAtom = atom((get) =>
  getLegendStatuses(
    get(providerMetaAtom),
    get(containerStatusesAtom),
    get(graphStatusesAtom),
  ),
);

/** The statuses' colours before the user's choices. */
export const defaultStatusColorsAtom = atom((get) =>
  getDefaultStatusColors(
    get(providerMetaAtom),
    get(legendStatusesAtom),
    get(containerStatusesAtom),
  ),
);

/**
 * The statuses' colours as used. The user's choices are kept too for
 * statuses not in the legend, e.g. pipelines from the colours that were kept
 * for every Zenhub workspace together.
 */
export const statusColorsAtom = atom<StatusColors>((get) => ({
  ...get(defaultStatusColorsAtom),
  ...get(statusColorOverridesAtom),
}));
