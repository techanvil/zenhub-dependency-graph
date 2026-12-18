import { schemeSet3 } from "d3";

import type { ContainerStatus, ProviderMeta } from "../providers/types";
import type { StatusColors } from "../graph/types";

/** Colours for statuses that have none, in turn. */
export const STATUS_PALETTE: readonly string[] = schemeSet3;

/**
 * The statuses to show in the legend, in order: the container's, then the
 * closed status, then any others the graph's issues have. Before any are
 * known, those the provider has default colours for.
 */
export function getLegendStatuses(
  meta: Pick<ProviderMeta, "closedStatus" | "defaultStatusColors">,
  containerStatuses: readonly ContainerStatus[],
  graphStatuses: readonly string[],
): string[] {
  if (!containerStatuses.length && !graphStatuses.length) {
    return Object.keys(meta.defaultStatusColors);
  }

  return [
    ...new Set([
      ...containerStatuses.map(({ name }) => name),
      meta.closedStatus,
      ...graphStatuses,
    ]),
  ];
}

/**
 * The statuses' colours, before the user's choices: the service's, else the
 * provider's defaults, else one from the palette.
 */
export function getDefaultStatusColors(
  meta: Pick<ProviderMeta, "defaultStatusColors">,
  statuses: readonly string[],
  containerStatuses: readonly ContainerStatus[],
): StatusColors {
  const serviceColors = new Map(
    containerStatuses.flatMap(({ name, color }) =>
      color ? [[name, color]] : [],
    ),
  );

  let paletteIndex = 0;

  return Object.fromEntries(
    statuses.map((status) => [
      status,
      serviceColors.get(status) ??
        meta.defaultStatusColors[status] ??
        STATUS_PALETTE[paletteIndex++ % STATUS_PALETTE.length],
    ]),
  );
}
