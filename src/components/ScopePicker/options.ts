import type { ChakraStylesConfig } from "chakra-react-select";

export interface Option<Value = string> {
  label: string;
  value: Value;
}

export function sortOptions(
  { label: a }: { label: string },
  { label: b }: { label: string },
) {
  return a.localeCompare(b);
}

export function entityToOption({
  name,
  id,
}: {
  name: string | null | undefined;
  id: string;
}): Option {
  return { label: name ?? "", value: id };
}

/**
 * Styles for the pickers' selects: they're narrow, so placeholders are kept
 * to one line, as a second makes the select taller than the others.
 */
export const pickerSelectStyles: ChakraStylesConfig<any, boolean, any> = {
  placeholder: (provided) => ({
    ...provided,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  }),
};
