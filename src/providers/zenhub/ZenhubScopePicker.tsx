/**
 * Chooses the Zenhub organisation, workspace, sprint and epic to graph.
 */
import { useCallback, useEffect, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Box, FormControl } from "@chakra-ui/react";
import { AsyncSelect, Select } from "chakra-react-select";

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
  sortOptions,
  type Option,
} from "../../components/ScopePicker/options";
import {
  RootIssueSelect,
  type RootOption,
} from "../../components/ScopePicker/RootIssueSelect";
import {
  getAllEpics,
  getAllOrganizations,
  getEpicInfo,
  getWorkspaces,
  type Workspace,
} from "./api";

type WorkspaceOption = Option & Omit<Workspace, "id">;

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
  const [chosenWorkspace, setChosenWorkspace] =
    useState<WorkspaceOption | null>(null);
  // `false` until loaded, for no default options.
  const [workspaceOptions, setWorkspaceOptions] = useState<
    WorkspaceOption[] | false
  >(false);
  const [epicOptions, setEpicOptions] = useState<RootOption[]>([]);
  const [chosenEpic, setChosenEpic] = useState<RootOption | null>(null);
  const [sprintOptions, setSprintOptions] = useState<SprintOption[]>([]);
  const [chosenSprint, setChosenSprint] = useState<SprintOption | null>(null);

  const APIKey = useAtomValue(APIKeyAtom);
  const appSettings = useAtomValue(appSettingsAtom);
  const [workspace, saveWorkspace] = useAtom(containerAtom);
  const [epic, saveEpic] = useAtom(rootAtom);
  const [sprint, saveSprint] = useAtom(iterationAtom);
  const setRootIssueTitle = useSetAtom(rootIssueTitleAtom);

  useEffect(() => {
    setRootIssueTitle(chosenEpic?.label ?? null);
  }, [chosenEpic, setRootIssueTitle]);

  const setChosenWorkspaceAndSprint = useCallback(
    (workspace: WorkspaceOption | null) => {
      setChosenWorkspace(workspace);

      if (workspace === null) {
        setSprintOptions([]);
        setChosenSprint(null);
        return;
      }

      const sprintOptions: SprintOption[] = workspace.sprints
        .map(({ name, id: value }) => ({
          name,
          label:
            name === workspace.activeSprint?.name
              ? `${name} (current)`
              : (name ?? ""),
          value,
        }))
        .sort(sortOptions);

      setSprintOptions(sprintOptions);

      const currentSprint = sprintOptions.find(({ name }) => name === sprint);
      if (currentSprint) {
        setChosenSprint(currentSprint);
      } else {
        setChosenSprint(null);
      }
    },
    [sprint],
  );

  useEffect(() => {
    if (isEmpty(APIKey)) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    getAllOrganizations(signal)
      .then((organizations) =>
        setOrganizationOptions(
          organizations.map(entityToOption).sort(sortOptions),
        ),
      )
      .catch((err) => {
        console.log("getAllOrganizations error", err);
        setOrganizationOptions([]);
      });

    return () => controller.abort("getAllOrganizations");
  }, [workspace, APIKey]);

  const loadOptions = useCallback(
    async function loadOptions(
      workspaceName: string,
      // FIXME: Use a shared signal, remove this default value.
      signal: AbortSignal = new AbortController().signal,
    ): Promise<WorkspaceOption[]> {
      if (isEmpty(workspaceName) || workspaceName.length < 2) {
        return [];
      }

      const workspaces = await getWorkspaces(workspaceName, signal);

      let options: WorkspaceOption[] = workspaces
        .map(
          ({
            name,
            id,
            zenhubOrganizationId,
            zenhubOrganizationName,
            sprints,
            activeSprint,
          }) => ({
            label: `${name} (${zenhubOrganizationName})`,
            value: id,
            name,
            zenhubOrganizationId,
            zenhubOrganizationName,
            sprints,
            activeSprint,
          }),
        )
        .sort(sortOptions);

      if (chosenOrganization) {
        options = options.filter(
          ({ zenhubOrganizationName }) =>
            zenhubOrganizationName === chosenOrganization?.label,
        );
      }

      return options;
    },
    [chosenOrganization],
  );

  useEffect(() => {
    if (isEmpty(APIKey) || isEmpty(workspace)) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;

    loadOptions(workspace, signal)
      .then((options) => {
        setWorkspaceOptions(options);

        if (options.length === 1) {
          setChosenWorkspaceAndSprint(options[0]);

          const organization = organizationOptions.find(
            ({ label }) => label === options[0].zenhubOrganizationName,
          );

          if (organization) {
            setChosenOrganization(organization);
          }
        }
      })
      .catch((err) => {
        console.log("loadOptions error", err);
        setWorkspaceOptions([]);
      });

    return () => controller.abort("loadOptions");
  }, [
    APIKey,
    organizationOptions,
    loadOptions,
    workspace,
    setChosenWorkspaceAndSprint,
  ]);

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

  const extraWorkspaceProps = chosenOrganization
    ? {
        placeholder: "Enter workspace name",
      }
    : {};

  return (
    <>
      <FormControl>
        <Box w="200px">
          <Select
            options={organizationOptions}
            value={chosenOrganization}
            onChange={(organization) => {
              setChosenOrganization(organization);
              setWorkspaceOptions([]);
              setChosenWorkspaceAndSprint(null);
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
          <AsyncSelect
            // cacheOptions
            loadOptions={(workspaceName) => loadOptions(workspaceName)}
            defaultOptions={workspaceOptions}
            value={chosenWorkspace}
            onChange={(workspace) => {
              if (!workspace) return;
              setChosenWorkspaceAndSprint(workspace);
              saveWorkspace(workspace.name ?? "");
            }}
            {...extraWorkspaceProps}
          />
        </Box>
      </FormControl>
      <FormControl>
        <Box w="200px">
          <Select
            options={sprintOptions}
            value={chosenSprint}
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
