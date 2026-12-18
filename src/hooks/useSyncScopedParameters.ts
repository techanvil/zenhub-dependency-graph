import { useEffect } from "react";
import { useAtomValue } from "jotai";

import { hiddenStatusesAtom, statusColorOverridesAtom } from "../store/atoms";
import { setSearchParam } from "../store/utils";

function useSyncParameter(param: string, value: object | null) {
  useEffect(() => {
    const url = new URL(window.location.href);
    setSearchParam(url, param, value);

    if (url.href !== window.location.href) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [param, value]);
}

/**
 * Keeps the settings kept for each scope (see `atomWithScopedPersistence`) in
 * the query string, so it always has those of the scope on show, e.g. when
 * the container changes, and a link carries them.
 */
export function useSyncScopedParameters() {
  useSyncParameter("statusColors", useAtomValue(statusColorOverridesAtom));
  useSyncParameter("hiddenStatuses", useAtomValue(hiddenStatusesAtom));
}
