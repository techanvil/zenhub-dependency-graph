import { atom } from "jotai";

import { removeAncestors } from "../graph/filters";
import { cloneGraphData } from "../utils/clone-graph-data";
import { appSettingsAtom, currentGraphDataAtom } from "./atoms";

// Its own atom, so other settings changing don't recompute the graph below.
const showAncestorDependenciesAtom = atom(
  (get) => get(appSettingsAtom).showAncestorDependencies,
);

/**
 * The graph as shown. `currentGraphDataAtom` holds every dependency, so that
 * pending changes are only the edges actually added or removed; with
 * ancestor dependencies hidden, this leaves out the ones implied by others.
 */
export const displayedGraphDataAtom = atom((get) => {
  const current = get(currentGraphDataAtom);

  if (!current || get(showAncestorDependenciesAtom)) {
    return current;
  }

  const displayed = cloneGraphData(current);
  removeAncestors(displayed);
  return displayed;
});
