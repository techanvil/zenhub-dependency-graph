/**
 * Chooses a Zenhub workspace: those viewed recently and those in use first,
 * with the rest a click, or some typing, away.
 *
 * An organization can have hundreds of workspaces, most of them made by
 * Zenhub for each repository long ago and never used since.
 */
import { useState } from "react";
import { Select, type GroupBase } from "chakra-react-select";

import {
  pickerSelectStyles,
  sortOptions,
  type Option,
} from "../../components/ScopePicker/options";
import type { OrganizationWorkspace, Workspace } from "./api";

export type WorkspaceOption = Option & Omit<Workspace, "id">;

type ShowAllOption = Option & { showAll: true };

// Says that not all of the workspaces could be loaded; it can't be chosen.
type NoticeOption = Option & { notice: true };

type Item = WorkspaceOption | ShowAllOption | NoticeOption;

export function workspaceToOption({
  id,
  name,
  zenhubOrganizationId,
  zenhubOrganizationName,
}: Workspace): WorkspaceOption {
  return {
    label: name,
    value: id,
    name,
    zenhubOrganizationId,
    zenhubOrganizationName,
  };
}

// The names Zenhub gave the workspaces it made for repositories.
const isUntitled = ({ name }: { name: string }) => /^Untitled - /.test(name);

/** Named workspaces first, then the untitled ones, each alphabetically. */
function sortWorkspaces(a: Workspace, b: Workspace) {
  return (
    Number(isUntitled(a)) - Number(isUntitled(b)) ||
    sortOptions({ label: a.name }, { label: b.name })
  );
}

export interface WorkspaceGroups {
  groups: GroupBase<WorkspaceOption>[];
  /** How many workspaces are left out, until all are shown. */
  hiddenCount: number;
}

/**
 * The workspaces, in groups: those viewed recently, those in use, then the
 * others, which are only shown when asked for, or when there's nothing else to
 * show. The chosen workspace is always shown.
 */
export function groupWorkspaces({
  workspaces,
  recentIds,
  chosenId,
  showAll,
}: {
  workspaces: readonly OrganizationWorkspace[];
  recentIds: readonly string[];
  chosenId: string | null;
  showAll: boolean;
}): WorkspaceGroups {
  const byId = new Map(
    workspaces.map((workspace) => [workspace.id, workspace]),
  );

  const recent = recentIds
    .map((id) => byId.get(id))
    .filter((workspace) => workspace !== undefined);

  const recentIdSet = new Set(recent.map(({ id }) => id));
  const rest = workspaces
    .filter(({ id }) => !recentIdSet.has(id))
    .sort(sortWorkspaces);

  const active = rest.filter(({ isActive }) => isActive);
  const others = rest.filter(({ isActive }) => !isActive);

  const showOthers = showAll || (recent.length === 0 && active.length === 0);
  const shownOthers = showOthers
    ? others
    : others.filter(({ id }) => id === chosenId);

  const groups = [
    { label: "Recently viewed", workspaces: recent },
    { label: "In use", workspaces: active },
    { label: "Others", workspaces: shownOthers },
  ]
    .filter(({ workspaces }) => workspaces.length > 0)
    .map(({ label, workspaces }) => ({
      label,
      options: workspaces.map(workspaceToOption),
    }));

  return { groups, hiddenCount: others.length - shownOthers.length };
}

export function WorkspaceSelect({
  workspaces,
  recentIds,
  value,
  onChange,
  isComplete,
  isLoading,
  noOptionsMessage,
}: {
  workspaces: readonly OrganizationWorkspace[];
  recentIds: readonly string[];
  value: WorkspaceOption | null;
  onChange: (workspace: WorkspaceOption) => void;
  /** Whether all of the organization's workspaces could be loaded. */
  isComplete: boolean;
  isLoading: boolean;
  noOptionsMessage: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [menuIsOpen, setMenuIsOpen] = useState(false);

  // What's typed is matched against every workspace, shown or not.
  const { groups, hiddenCount } = groupWorkspaces({
    workspaces,
    recentIds,
    chosenId: value?.value ?? null,
    showAll: showAll || inputValue !== "",
  });

  const options: (Item | GroupBase<Item>)[] = [
    ...groups,
    ...(hiddenCount > 0
      ? [
          {
            label: `Show ${hiddenCount} more…`,
            value: "",
            showAll: true as const,
          },
        ]
      : []),
    ...(!isComplete && !isLoading
      ? [
          {
            label: "Some workspaces couldn't be loaded",
            value: "",
            notice: true as const,
          },
        ]
      : []),
  ];

  return (
    <Select<Item, false, GroupBase<Item>>
      options={options}
      value={value}
      isLoading={isLoading}
      placeholder="Workspace..."
      chakraStyles={pickerSelectStyles}
      noOptionsMessage={() => noOptionsMessage}
      isOptionDisabled={(item) => "notice" in item}
      // The notice is kept when searching, as what's searched for may be one
      // of the workspaces that couldn't be loaded.
      filterOption={({ data, label }, input) =>
        "notice" in data ||
        label.toLowerCase().includes(input.trim().toLowerCase())
      }
      menuIsOpen={menuIsOpen}
      onMenuOpen={() => setMenuIsOpen(true)}
      onMenuClose={() => setMenuIsOpen(false)}
      onInputChange={setInputValue}
      onChange={(item) => {
        if (!item) return;

        if ("notice" in item) return;

        if ("showAll" in item) {
          setShowAll(true);
          // Selecting an option closes the menu, so open it again.
          setMenuIsOpen(true);
          return;
        }

        onChange(item);
      }}
    />
  );
}
