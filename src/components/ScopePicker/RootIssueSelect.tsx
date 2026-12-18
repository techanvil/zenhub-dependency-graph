import { useSetAtom } from "jotai";
import { Box, FormControl } from "@chakra-ui/react";
import { CreatableSelect } from "chakra-react-select";

import { rootAtom } from "../../store/atoms";
import { pickerSelectStyles, type Option } from "./options";

export type RootOption = Option<string>;

/** Saves the root issue, so its graph is shown. */
export function useSelectRoot() {
  const saveRoot = useSetAtom(rootAtom);

  return function selectRoot(root: string) {
    // Clear the coordinate overrides from the query string when changing the
    // root issue, so the coords for the new one can be loaded from localStorage.
    // TODO, a big refactor is needed to handle params and state better.
    const url = new URL(window.location.href);
    url.searchParams.delete("coordinateOverrides");
    window.history.pushState({}, "", url);

    saveRoot(root);
  };
}

/**
 * Chooses the root issue (e.g. an epic) from those listed, or any issue by
 * what the user enters, as `parseInput` understands it.
 */
export function RootIssueSelect({
  options,
  chosen,
  setChosen,
  placeholder,
  inputHint,
  parseInput,
  formatRoot,
}: {
  options: RootOption[];
  chosen: RootOption | null;
  setChosen: (root: RootOption) => void;
  placeholder: string;
  /**
   * Says how to enter an issue that isn't listed, e.g. "Enter an issue
   * number". Shown when nothing listed matches what's entered.
   */
  inputHint: string;
  /** The root the input refers to, or null if it doesn't refer to one. */
  parseInput: (input: string) => string | null;
  /** How to show a root that isn't listed, e.g. "#123". */
  formatRoot: (root: string) => string;
}) {
  const selectRoot = useSelectRoot();

  return (
    <FormControl>
      <Box w="200px">
        <CreatableSelect
          options={options}
          value={chosen}
          placeholder={placeholder}
          chakraStyles={pickerSelectStyles}
          noOptionsMessage={() => inputHint}
          isValidNewOption={(input) => {
            const root = parseInput(input);
            return (
              root !== null && !options.some(({ value }) => value === root)
            );
          }}
          formatCreateLabel={(input) =>
            `Use issue ${formatRoot(parseInput(input)!)}`
          }
          onCreateOption={(input) => {
            // Only called for inputs `isValidNewOption` accepts, which parse.
            const root = parseInput(input)!;
            // Show what was entered until the issue title has been fetched.
            setChosen({ label: formatRoot(root), value: root });
            selectRoot(root);
          }}
          onChange={(chosen) => {
            if (!chosen) return;
            selectRoot(chosen.value);
          }}
        />
      </Box>
    </FormControl>
  );
}
