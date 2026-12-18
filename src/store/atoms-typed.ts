import { atom } from "jotai";

// TODO: Migrate the JS atoms to this file.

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
