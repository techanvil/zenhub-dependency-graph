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
