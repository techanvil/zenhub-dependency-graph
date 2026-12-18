import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { useProvider } from "../providers";
import {
  APIKeyAtom,
  containerAtom,
  containerStatusesAtom,
} from "../store/atoms";

/**
 * Fetches the current container's statuses (e.g. a Zenhub workspace's
 * pipelines) into `containerStatusesAtom`, for the legend and their colours.
 */
export function useContainerStatuses() {
  const provider = useProvider();
  const APIKey = useAtomValue(APIKeyAtom);
  const container = useAtomValue(containerAtom);
  const setContainerStatuses = useSetAtom(containerStatusesAtom);

  useEffect(() => {
    setContainerStatuses([]);

    if (!APIKey || !container) {
      return;
    }

    const controller = new AbortController();

    provider
      .getStatuses(container, controller.signal)
      .then((statuses) => {
        if (!controller.signal.aborted) {
          setContainerStatuses(statuses);
        }
      })
      .catch((err) => {
        console.log("getStatuses error", err);
      });

    return () => controller.abort("getStatuses");
  }, [provider, APIKey, container, setContainerStatuses]);
}
