import { atom, createStore, type Getter, type PrimitiveAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { withUndo } from "jotai-history";
import { appSettingDefaults } from "../constants";
import { additionalColorDefaults } from "../graph/constants";
import {
  atomWithParameterPersistence,
  atomWithQueryParameter,
  atomWithScopedPersistence,
} from "./utils";
import { toFixedDecimalPlaces } from "../graph/geometry";
import {
  DEFAULT_PROVIDER_ID,
  getProviderMeta,
  isProviderId,
  providerMetas,
} from "../providers/meta";
import type {
  ContainerStatus,
  GraphScope,
  ProviderId,
} from "../providers/types";
import type {
  AppSettings,
  CoordinateOverrides,
  GraphData,
  GraphNodeData,
  StatusColors,
} from "../graph/types";

export const PANES = {
  NONE: "none",
  SETTINGS: "settings",
  LEGEND: "legend",
  EXTERNAL: "external",
} as const;

export type Pane = (typeof PANES)[keyof typeof PANES];

export const store = createStore();

export const activePaneAtom = atom<Pane>(PANES.NONE);

// Issues removed from the graph by each filter.
export const externalIssuesAtom = atom<readonly GraphNodeData[] | undefined>(
  undefined,
);
export const selfContainedIssuesAtom = atom<
  readonly GraphNodeData[] | undefined
>(undefined);
export const hiddenIssuesAtom = atom<readonly GraphNodeData[] | undefined>(
  undefined,
);

// --- Provider ---

/**
 * Links from before there were other providers say what to graph, but not
 * where from, which is always Zenhub. Without this, the provider in local
 * storage would be used.
 */
function addSourceToZenhubLink() {
  const url = new URL(window.location.href);
  const { searchParams } = url;

  if (
    !searchParams.has("source") &&
    (searchParams.has("workspace") || searchParams.has("epic"))
  ) {
    searchParams.set("source", "zenhub");
    window.history.replaceState(window.history.state, "", url);
  }
}

addSourceToZenhubLink();

/** The service issues are graphed from. */
export const providerIdAtom = atomWithParameterPersistence<ProviderId>(
  "source",
  DEFAULT_PROVIDER_ID,
  {
    bootstrapOptions: {
      parse: (id) => (isProviderId(id) ? id : DEFAULT_PROVIDER_ID),
    },
  },
);

export const providerMetaAtom = atom((get) =>
  getProviderMeta(get(providerIdAtom)),
);

/** Each provider's API key, kept in local storage. */
const apiKeyAtoms = Object.fromEntries(
  Object.values(providerMetas).map(({ id, auth }) => [
    id,
    atomWithStorage(auth.storageKey, "", undefined, { getOnInit: true }),
  ]),
) as Record<ProviderId, ReturnType<typeof atomWithStorage<string>>>;

/** The provider's API key, for its client. */
export function getAPIKey(providerId: ProviderId) {
  return store.get(apiKeyAtoms[providerId]);
}

/** The current provider's API key. */
export const APIKeyAtom = atom(
  (get) => get(apiKeyAtoms[get(providerIdAtom)]),
  (get, set, APIKey: string) => set(apiKeyAtoms[get(providerIdAtom)], APIKey),
);

export type ColorModePreference = "light" | "dark" | "system";

export const colorModePreferenceAtom = atomWithStorage<ColorModePreference>(
  "colorModePreference",
  "system",
  undefined,
  { getOnInit: true },
);

export const appSettingsAtom = atomWithParameterPersistence<AppSettings>(
  "appSettings",
  // Initial value. Only filled in with the defaults when bootstrapped from the
  // query string, so settings can be missing until they're first saved.
  {} as AppSettings,
  {
    bootstrapOptions: {
      isObject: true,
      parse: (appSettings) => ({
        ...appSettingDefaults,
        ...appSettings,
      }),
    },
  },
);

// --- Scope: which graph to show (see `GraphScope`) ---
// The query parameters keep the names they had before there were other
// providers, so that links still work.

/**
 * Where issues are organised, e.g. a Zenhub workspace name. It shouldn't
 * really be persisted to local storage, but it's kept for convenience.
 */
export const containerAtom = atomWithParameterPersistence("workspace", "");

/** The issue whose graph is shown, e.g. a Zenhub epic's number. */
export const rootAtom = atomWithQueryParameter("epic", "", {
  parse: (root) => root.trim(),
});

/** The iteration whose issues are outlined, e.g. a Zenhub sprint name. */
export const iterationAtom = atomWithQueryParameter("sprint", "");

/** The root issue's title, as the provider's picker found it. */
export const rootIssueTitleAtom = atom<string | null>(null);

/**
 * Says whose graph is chosen, e.g. which epic's, to tell graphs apart: a
 * graph switching to another root issue's is animated, and has its own
 * saved positions and zoom. The iteration only changes which issues are
 * outlined, so it's the same graph.
 */
export const rootKeyAtom = atom((get) =>
  JSON.stringify([get(providerIdAtom), get(rootAtom)]),
);

/**
 * What was last chosen with each provider, kept in local storage, so it's
 * chosen again on switching back to the provider.
 */
const providerScopeAtoms = Object.fromEntries(
  Object.values(providerMetas).map(({ id }) => [
    id,
    atomWithStorage<GraphScope | null>(`scope-${id}`, null, undefined, {
      getOnInit: true,
    }),
  ]),
) as Record<ProviderId, ReturnType<typeof atomWithStorage<GraphScope | null>>>;

/**
 * Switches to the provider, choosing what was last chosen with it, as what's
 * chosen with one provider means nothing to another.
 */
export const switchProviderAtom = atom(
  null,
  (get, set, providerId: ProviderId) => {
    const previousProviderId = get(providerIdAtom);

    if (providerId === previousProviderId) {
      return;
    }

    set(providerScopeAtoms[previousProviderId], {
      container: get(containerAtom),
      root: get(rootAtom),
      iteration: get(iterationAtom),
    });

    // Positions in the query string are for the graph on show, and would
    // otherwise be saved for the next one on reloading (see
    // `coordinateOverridesAtom`).
    const url = new URL(window.location.href);
    url.searchParams.delete("coordinateOverrides");
    window.history.replaceState(window.history.state, "", url);

    const scope = get(providerScopeAtoms[providerId]);

    set(containerAtom, scope?.container ?? "");
    set(rootAtom, scope?.root ?? "");
    set(iterationAtom, scope?.iteration ?? "");
    set(providerIdAtom, providerId);
  },
);

// --- Statuses ---

/** The current container's statuses, in order, once the provider has them. */
export const containerStatusesAtom = atom<readonly ContainerStatus[]>([]);

/**
 * The statuses of the graph's issues as fetched, before filters remove any
 * (e.g. hidden statuses, which mustn't leave the legend).
 */
export const graphStatusesAtom = atom<readonly string[]>([]);

/** Settings that are kept for each provider and container. */
function getStatusScope(get: Getter) {
  const container = get(containerAtom);
  return container ? `${get(providerIdAtom)}-${container}` : null;
}

function getBootstrapStatusScope() {
  const url = new URL(window.location.href);
  const providerId = url.searchParams.get("source") ?? DEFAULT_PROVIDER_ID;
  const container = url.searchParams.get("workspace");
  return container ? `${getProviderMeta(providerId).id}-${container}` : null;
}

// Before they were kept for each provider and container, Zenhub's status
// settings were kept for every workspace together, under these keys.
export function getLegacyStatusStorageKey(legacyKey: string) {
  return (scope: string) => (scope.startsWith("zenhub-") ? legacyKey : null);
}

/**
 * The colours the user has chosen for statuses, by status, for the current
 * provider and container. Null if none have been chosen there. See
 * src/store/status-colors.ts for the colours used.
 */
export const statusColorOverridesAtom = atomWithScopedPersistence<StatusColors>(
  "statusColors",
  {
    getScope: getStatusScope,
    getBootstrapScope: getBootstrapStatusScope,
    getStorageKey: (scope) => `statusColors-${scope}`,
    legacy: {
      param: "pipelineColors",
      getStorageKey: getLegacyStatusStorageKey("pipelineColors"),
    },
  },
);

const hiddenStatusesStorageAtom = atomWithScopedPersistence<
  Record<string, boolean>
>("hiddenStatuses", {
  getScope: getStatusScope,
  getBootstrapScope: getBootstrapStatusScope,
  getStorageKey: (scope) => `hiddenStatuses-${scope}`,
  legacy: {
    param: "pipelineHidden",
    getStorageKey: getLegacyStatusStorageKey("pipelineHidden"),
  },
});

const noHiddenStatuses: Record<string, boolean> = {};

/** The statuses whose issues are hidden, for the current container. */
export const hiddenStatusesAtom = atom(
  (get) => get(hiddenStatusesStorageAtom) ?? noHiddenStatuses,
  (_get, set, hiddenStatuses: Record<string, boolean>) =>
    set(hiddenStatusesStorageAtom, hiddenStatuses),
);

export const additionalColorsAtom = atomWithParameterPersistence<
  Record<string, string>
>("additionalColors", additionalColorDefaults, {
  bootstrapOptions: {
    isObject: true,
  },
});

// --- Layout ---

function getBootstrapLayoutStorageKey() {
  const url = new URL(window.location.href);

  // By now the root issue should be set. If not, bail out.
  const root = url.searchParams.get("epic");
  if (!root) return null;

  const providerId = url.searchParams.get("source") ?? DEFAULT_PROVIDER_ID;
  return getProviderMeta(providerId).getLayoutStorageKey(root);
}

// Null once the layout has been reset.
export const coordinateOverridesAtom =
  atomWithParameterPersistence<CoordinateOverrides | null>(
    "coordinateOverrides",
    {},
    {
      bootstrapOptions: {
        isObject: true,
        getLocalStorageKey: getBootstrapLayoutStorageKey,
        toLocalStorageValue: (coordinateOverrides) => {
          if (!coordinateOverrides) return null;

          const url = new URL(window.location.href);

          // By now the root issue should be set. If not, bail out.
          const root = url.searchParams.get("epic");
          if (!root) return null;

          return coordinateOverridesToLocalStorageValue(
            coordinateOverrides,
            root,
          );
        },
      },
      runtimeOptions: {
        getLocalStorageKey: (get) => {
          const root = get(rootAtom);
          if (!root) return null;

          return get(providerMetaAtom).getLayoutStorageKey(root);
        },
      },
    },
  );

export const undoCoordinateOverridesAtom = withUndo(
  // `withUndo` only sets values from its history, never update functions, so
  // an atom set with plain values will do.
  coordinateOverridesAtom as PrimitiveAtom<CoordinateOverrides | null>,
  100,
);

// Legacy coordinate overrides were kept for all Zenhub epics together, by epic
// number. Only Zenhub's graphs were laid out then.
type LegacyCoordinateOverrides = Record<
  string,
  Record<string, { x: number | string; y: number | string }>
>;

function coordinateOverridesToLocalStorageValue(
  coordinateOverrides: CoordinateOverrides | LegacyCoordinateOverrides,
  epic: string,
): CoordinateOverrides {
  function firstValue(obj: unknown) {
    return Object.values(obj as object)[0];
  }

  const isOldFormat =
    typeof firstValue(coordinateOverrides) === "object" &&
    typeof firstValue(firstValue(coordinateOverrides)) === "object";

  if (isOldFormat) {
    // Migrate legacy coordinateOverrides to new format.
    Object.entries(coordinateOverrides as LegacyCoordinateOverrides).forEach(
      ([epicNumber, epicOverrides]) => {
        localStorage.setItem(
          `coordinateOverrides-${epicNumber}`,
          JSON.stringify(
            Object.entries(epicOverrides).reduce(
              (overrides, [issueNumber, coordinates]) => {
                overrides[issueNumber] = {
                  x: toFixedDecimalPlaces(parseFloat(`${coordinates.x}`), 1),
                  y: toFixedDecimalPlaces(parseFloat(`${coordinates.y}`), 1),
                };

                return overrides;
              },
              {} as CoordinateOverrides,
            ),
          ),
        );
      },
    );

    localStorage.removeItem("coordinateOverrides");

    return JSON.parse(
      localStorage.getItem(`coordinateOverrides-${epic}`) || "{}",
    );
  }

  return coordinateOverrides as CoordinateOverrides;
}

// The graph as shown, including dependency edits not yet applied.
export const currentGraphDataAtom = atom<GraphData | undefined>(undefined);
// Last-known persisted dependency state for the currently loaded graph.
// In-memory only (not persisted to localStorage).
export const baselineGraphDataAtom = atom<GraphData | undefined>(undefined);

// Issue the user has searched for. Setting it pans the graph to that issue and
// highlights it; null clears the highlight.
export const focusedIssueIdAtom = atom<string | null>(null);

// Number of issues currently lassooed on the graph. In-memory only, as the
// selection is cleared whenever the graph is reloaded.
export const selectedIssueCountAtom = atom(0);

export interface IssueData {
  id: string;
  displayId: string;
  title: string;
  body: string;
  htmlUrl: string;
  assignees: readonly string[];
  estimate?: string;
  status: string;
}

export interface IssuePreviewPopupAtom {
  isOpen: boolean;
  issueData: IssueData | null;
  position: { x: number; y: number };
  isMeasuring: boolean;
  /** Where the issue's node is on screen, in client coordinates. */
  anchor: { x: number; y: number } | null;
}

export const closedIssuePreviewPopup: IssuePreviewPopupAtom = {
  isOpen: false,
  issueData: null,
  position: { x: 0, y: 0 },
  isMeasuring: false,
  anchor: null,
};

// Issue preview popup atoms
export const issuePreviewPopupAtom = atom<IssuePreviewPopupAtom>(
  closedIssuePreviewPopup,
);
