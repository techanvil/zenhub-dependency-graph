/**
 * Chooses the Zenhub organisation, workspace, sprint and epic to graph.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Box, FormControl } from "@chakra-ui/react";
import { Select } from "chakra-react-select";

import { isEmpty } from "../../utils/common";
import {
  APIKeyAtom,
  appSettingsAtom,
  containerAtom,
  iterationAtom,
  rootAtom,
  rootIssueTitleAtom,
} from "../../store/atoms";
import {
  entityToOption,
  pickerSelectStyles,
  sortOptions,
  type Option,
} from "../../components/ScopePicker/options";
import {
  RootIssueSelect,
  type RootOption,
} from "../../components/ScopePicker/RootIssueSelect";
import {
  findWorkspace,
  getAllEpics,
  getAllOrganizations,
  getEpicInfo,
  getOrganizationWorkspaces,
  getRecentlyViewedWorkspaceIds,
  getWorkspaceSprints,
  type OrganizationWorkspace,
} from "./api";
import {
  WorkspaceSelect,
  workspaceToOption,
  type WorkspaceOption,
} from "./WorkspaceSelect";

interface SprintOption extends Option {
  name: string | null | undefined;
}

function parseIssueNumber(input: string) {
  const trimmed = input.trim().replace(/^#/, "");
  return /^\d+$/.test(trimmed) ? `${parseInt(trimmed, 10)}` : null;
}

export default function ZenhubScopePicker() {
  const [organizationOptions, setOrganizationOptions] = useState<Option[]>([]);
  const [chosenOrganization, setChosenOrganization] = useState<Option | null>(
    null,
  );
  const [workspaces, setWorkspaces] = useState<OrganizationWorkspace[]>([]);
  const [recentWorkspaceIds, setRecentWorkspaceIds] = useState<string[]>([]);
  const [isWorkspaceListComplete, setIsWorkspaceListComplete] = useState(true);
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = useState(false);
  const [chosenWorkspace, setChosenWorkspace] =
    useState<WorkspaceOption | null>(null);
  const [epicOptions, setEpicOptions] = useState<RootOption[]>([]);
  const [chosenEpic, setChosenEpic] = useState<RootOption | null>(null);
  const [sprintOptions, setSprintOptions] = useState<SprintOption[]>([]);

  const APIKey = useAtomValue(APIKeyAtom);
  const appSettings = useAtomValue(appSettingsAtom);
  const [workspace, saveWorkspace] = useAtom(containerAtom);
  const [epic, saveEpic] = useAtom(rootAtom);
  const [sprint, saveSprint] = useAtom(iterationAtom);
  const setRootIssueTitle = useSetAtom(rootIssueTitleAtom);

  const chosenWorkspaceRef = useRef(chosenWorkspace);
  chosenWorkspaceRef.current = chosenWorkspace;

  const chosenSprint = useMemo(
    () => sprintOptions.find(({ name }) => name === sprint) ?? null,
    [sprintOptions, sprint],
  );

  useEffect(() => {
    setRootIssueTitle(chosenEpic?.label ?? null);
  }, [chosenEpic, setRootIssueTitle]);

  useEffect(() => {
    if (isEmpty(APIKey)) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    getAllOrganizations(signal)
      .then((organizations) => {
        const options = organizations.map(entityToOption).sort(sortOptions);
        setOrganizationOptions(options);

        // With only one organization, there's nothing to choose.
        if (options.length === 1) {
          setChosenOrganization((chosen) => chosen ?? options[0]);
        }
      })
      .catch((err) => {
        console.log("getAllOrganizations error", err);
        setOrganizationOptions([]);
      });

    return () => controller.abort("getAllOrganizations");
  }, [APIKey]);

  // The workspace saved in the URL is found by name with one search, rather
  // than by listing the organization's workspaces, so it's shown, and its
  // sprints and epics are loaded, without waiting for the list.
  useEffect(() => {
    if (isEmpty(APIKey) || isEmpty(workspace)) {
      return;
    }

    if (chosenWorkspaceRef.current?.name === workspace) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    findWorkspace(workspace, signal)
      .then((found) => {
        if (!found) {
          return;
        }

        setChosenWorkspace(workspaceToOption(found));
        setChosenOrganization((chosen) =>
          chosen?.value === found.zenhubOrganizationId
            ? chosen
            : {
                label: found.zenhubOrganizationName,
                value: found.zenhubOrganizationId,
              },
        );
      })
      .catch((err) => {
        console.log("findWorkspace error", err);
      });

    return () => controller.abort("findWorkspace");
  }, [APIKey, workspace]);

  useEffect(() => {
    if (isEmpty(APIKey) || !chosenOrganization) {
      setWorkspaces([]);
      setRecentWorkspaceIds([]);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    // Don't offer the previous organization's workspaces while loading.
    setWorkspaces([]);
    setRecentWorkspaceIds([]);
    setIsWorkspaceListComplete(true);
    setIsLoadingWorkspaces(true);

    Promise.all([
      getOrganizationWorkspaces(
        { id: chosenOrganization.value, name: chosenOrganization.label },
        signal,
      ),
      // The list is still useful without knowing which were viewed recently.
      getRecentlyViewedWorkspaceIds(chosenOrganization.value, signal).catch(
        (err) => {
          console.log("getRecentlyViewedWorkspaceIds error", err);
          return [];
        },
      ),
    ])
      .then(([{ workspaces, isComplete }, recentIds]) => {
        setWorkspaces(workspaces);
        setRecentWorkspaceIds(recentIds);
        setIsWorkspaceListComplete(isComplete);
      })
      .catch((err) => {
        if (signal.aborted) return;
        console.log("getOrganizationWorkspaces error", err);
        setWorkspaces([]);
        setRecentWorkspaceIds([]);
        setIsWorkspaceListComplete(false);
      })
      .finally(() => {
        if (!signal.aborted) setIsLoadingWorkspaces(false);
      });

    return () => controller.abort("getOrganizationWorkspaces");
  }, [APIKey, chosenOrganization]);

  useEffect(() => {
    if (isEmpty(APIKey) || !chosenWorkspace) {
      setSprintOptions([]);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    getWorkspaceSprints(chosenWorkspace.value, signal)
      .then(({ sprints, activeSprint }) => {
        setSprintOptions(
          sprints
            .map(({ name, id: value }) => ({
              name,
              label:
                name === activeSprint?.name
                  ? `${name} (current)`
                  : (name ?? ""),
              value,
            }))
            .sort(sortOptions),
        );
      })
      .catch((err) => {
        if (signal.aborted) return;
        console.log("getWorkspaceSprints error", err);
        setSprintOptions([]);
      });

    return () => controller.abort("getWorkspaceSprints");
  }, [APIKey, chosenWorkspace]);

  useEffect(() => {
    if (
      isEmpty(APIKey) ||
      !chosenWorkspace ||
      isEmpty(chosenWorkspace.zenhubOrganizationId)
    ) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    getAllEpics(
      chosenWorkspace.value,
      chosenWorkspace.zenhubOrganizationId,
      signal,
    )
      .then((epics) => {
        const visibleEpics = appSettings.showClosedEpics
          ? epics
          : epics.filter(({ closedAt }) => closedAt === null);

        const options: RootOption[] = visibleEpics
          .map(({ title: label, number }) => ({
            label,
            value: `${number}`,
          }))
          .sort(sortOptions);

        setEpicOptions(options);

        const currentEpic = options.find(({ value }) => value === epic);
        if (currentEpic) {
          setChosenEpic(currentEpic);
          return;
        }

        const epicNumber = parseIssueNumber(epic);
        if (!epicNumber) {
          return;
        }

        // The epic isn't in the list (e.g. it was entered by issue number, or
        // is closed and closed epics are hidden), so look it up directly.
        getEpicInfo(workspace, parseInt(epicNumber, 10), signal)
          .then((epicInfo) => {
            setChosenEpic({
              label: epicInfo?.title ?? `#${epic}`,
              value: epic,
            });
          })
          .catch((err) => {
            console.log("getEpicInfo error", err);
          });
      })
      .catch((err) => {
        console.log("getAllEpics error", err);
        setEpicOptions([]);
      });

    return () => controller.abort("getAllEpics");
  }, [APIKey, appSettings.showClosedEpics, chosenWorkspace, epic, workspace]);

  return (
    <>
      <FormControl>
        <Box w="200px">
          <Select
            options={organizationOptions}
            value={chosenOrganization}
            placeholder="Organization..."
            chakraStyles={pickerSelectStyles}
            onChange={(organization) => {
              if (organization?.value === chosenOrganization?.value) return;
              setChosenOrganization(organization);
              setChosenWorkspace(null);
              saveWorkspace("");
              setEpicOptions([]);
              setChosenEpic(null);
              saveEpic("");
            }}
          />
        </Box>
      </FormControl>
      <FormControl>
        <Box w="200px">
          <WorkspaceSelect
            // Show only some of another organization's workspaces at first.
            key={chosenOrganization?.value}
            workspaces={workspaces}
            recentIds={recentWorkspaceIds}
            isComplete={isWorkspaceListComplete}
            value={chosenWorkspace}
            isLoading={isLoadingWorkspaces}
            noOptionsMessage={
              chosenOrganization
                ? "No workspaces found"
                : "Choose an organization first"
            }
            onChange={(workspace) => {
              setChosenWorkspace(workspace);
              saveWorkspace(workspace.name);
            }}
          />
        </Box>
      </FormControl>
      <FormControl>
        <Box w="200px">
          <Select
            options={sprintOptions}
            value={chosenSprint}
            placeholder="Sprint..."
            chakraStyles={pickerSelectStyles}
            onChange={(chosenSprint) => {
              if (!chosenSprint) return;
              saveSprint(chosenSprint.name ?? "");
            }}
          />
        </Box>
      </FormControl>
      <RootIssueSelect
        options={epicOptions}
        chosen={chosenEpic}
        setChosen={setChosenEpic}
        placeholder="Epic, or issue #..."
        inputHint="Enter an issue number"
        parseInput={parseIssueNumber}
        formatRoot={(root) => `#${root}`}
      />
    </>
  );
}
