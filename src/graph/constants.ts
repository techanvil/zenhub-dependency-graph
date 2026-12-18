// const pipelineColors = {
//   Triage: "#de425b",
//   Stalled: "#ea6158",
//   Backlog: "#f27e59",
//   "Acceptance Criteria": "#f79960",
//   "Acceptance Criteria Review": "#fbb46c",
//   "Implementation Brief": "#fdce7f",
//   "Implementation Brief Review": "#ffe796",
//   "Execution Backlog": "#e3d881",
//   Execution: "#c7c96d",
//   "Code Review": "#a9ba5b",
//   "Merge Review": "#8bac4b",
//   QA: "#6b9e3d",
//   Approval: "#488f31",
//   Closed: "#388f21",
// };

// Pastelised colors:
export const pipelineColorDefaults: Record<string, string> = {
  Triage: "#f1c1cf",
  Stalled: "#f4c3c2",
  Backlog: "#f8d0c1",
  "Acceptance Criteria": "#fbd9c7",
  "Acceptance Criteria Review": "#fddfb3",
  "Implementation Brief": "#ffe8c8",
  "Implementation Brief Review": "#fff4db",
  "Execution Backlog": "#f5efd3",
  Execution: "#e4e7cc",
  "Code Review": "#cdddb5",
  "Merge Review": "#b9cfa7",
  QA: "#a1ca9f",
  Approval: "#89b85f",
  Closed: "#7bb255",
};

export const additionalColorDefaults: Record<string, string> = {
  "Selected sprint": "#00f",
};

export const pipelineAbbreviations: Record<string, string> = {
  Triage: "T",
  Stalled: "S",
  Backlog: "B",
  "Acceptance Criteria": "AC",
  "Acceptance Criteria Review": "ACR",
  "Implementation Brief": "IB",
  "Implementation Brief Review": "IBR",
  "Execution Backlog": "EB",
  Execution: "E",
  "Code Review": "CR",
  "Merge Review": "MR",
  QA: "QA",
  Approval: "A",
  Closed: "C",
};

(window as any).zdgDebugInfo = {
  ...((window as any).zdgDebugInfo || {}),
  pipelineColorDefaults,
  additionalColorDefaults,
  pipelineAbbreviations,
};
