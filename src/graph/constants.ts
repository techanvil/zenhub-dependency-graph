// Colours for things other than statuses, keyed by the label they had when
// they were first saved. The legend shows them with the provider's terms.
export const additionalColorDefaults: Record<string, string> = {
  "Selected sprint": "#00f",
};

/** The key in `additionalColorDefaults` for the chosen iteration's outline. */
export const CHOSEN_ITERATION_COLOR_KEY = "Selected sprint";

(window as any).zdgDebugInfo = {
  ...((window as any).zdgDebugInfo || {}),
  additionalColorDefaults,
};
