import { atom, createStore, type PrimitiveAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { withUndo } from "jotai-history";
import { appSettingDefaults } from "../constants";
import {
  additionalColorDefaults,
  pipelineColorDefaults,
} from "../graph/constants";
import { atomWithParameterPersistence, atomWithQueryParameter } from "./utils";
import { toFixedDecimalPlaces } from "../graph/geometry";
import type {
  AppSettings,
  CoordinateOverrides,
  GraphData,
  GraphNodeData,
  PipelineColors,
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
export const nonEpicIssuesAtom = atom<readonly GraphNodeData[] | undefined>(
  undefined,
);
export const selfContainedIssuesAtom = atom<
  readonly GraphNodeData[] | undefined
>(undefined);
export const hiddenIssuesAtom = atom<readonly GraphNodeData[] | undefined>(
  undefined,
);

export const APIKeyAtom = atomWithStorage("zenhubAPIKey", "", undefined, {
  getOnInit: true,
});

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

// Workspace should not really be persisted to local storage, but we'll keep it persistent for convenience.
export const workspaceAtom = atomWithParameterPersistence("workspace", "");

export const epicAtom = atomWithQueryParameter<number | "">("epic", "", {
  // An epic that isn't a number, e.g. from a mistyped URL, is no epic.
  parse: (v) => {
    const epic = parseInt(v, 10);
    return Number.isFinite(epic) ? epic : "";
  },
});

export const sprintAtom = atomWithQueryParameter("sprint", "");

export const pipelineColorsAtom = atomWithParameterPersistence<PipelineColors>(
  "pipelineColors",
  pipelineColorDefaults,
  {
    bootstrapOptions: {
      isObject: true,
    },
  },
);

export const additionalColorsAtom = atomWithParameterPersistence<
  Record<string, string>
>("additionalColors", additionalColorDefaults, {
  bootstrapOptions: {
    isObject: true,
  },
});

// TODO: Merge pipelineColors and pipelineHidden if more pipeline settings are added?
export const pipelineHiddenAtom = atomWithParameterPersistence<
  Record<string, boolean>
>(
  "pipelineHidden",
  {},
  {
    bootstrapOptions: {
      isObject: true,
    },
  },
);

// Null once the layout has been reset.
export const coordinateOverridesAtom =
  atomWithParameterPersistence<CoordinateOverrides | null>(
    "coordinateOverrides",
    {},
    {
      bootstrapOptions: {
        isObject: true,
        getLocalStorageKey: () => {
          const url = new URL(window.location.href);

          // By now the epic should be set. If not, bail out.
          const epic = url.searchParams.get("epic");
          if (!epic) return null;

          return `coordinateOverrides-${epic}`;
        },
        toLocalStorageValue: (coordinateOverrides) => {
          if (!coordinateOverrides) return null;

          const url = new URL(window.location.href);

          // By now the epic should be set. If not, bail out.
          const epic = url.searchParams.get("epic");
          if (!epic) return null;

          return coordinateOverridesToLocalStorageValue(
            coordinateOverrides,
            epic,
          );
        },
      },
      runtimeOptions: {
        getLocalStorageKey: (get) => {
          const epic = get(epicAtom);
          if (!epic) return null;

          return `coordinateOverrides-${epic}`;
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

// Legacy coordinate overrides were kept for all epics together, by epic number.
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

// The graph as shown, including dependency edits not yet applied to Zenhub.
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
  title: string;
  body: string;
  htmlUrl: string;
  assignees: readonly string[];
  estimate?: string;
  pipelineName: string;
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
