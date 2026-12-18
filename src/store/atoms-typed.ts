import { atom, type WritableAtom } from "jotai";

import type { GraphNodeData } from "../graph/types";

// TODO: Migrate the JS atoms to this file.

/**
 * An atom set with a plain value, like those from `atomWithParameterPersistence`
 * and `atomWithQueryParameter` in ./utils.js. For typing those with JSDoc.
 */
export type ValueAtom<T> = WritableAtom<T, [T], void>;

// The graph as shown, including dependency edits not yet applied to Zenhub.
export const currentGraphDataAtom = atom<GraphNodeData[] | undefined>(
  undefined,
);
// Last-known persisted dependency state for the currently loaded graph.
// In-memory only (not persisted to localStorage).
export const baselineGraphDataAtom = atom<GraphNodeData[] | undefined>(
  undefined,
);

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
  assignees: string[];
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
