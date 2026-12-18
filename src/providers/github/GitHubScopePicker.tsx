/**
 * Chooses the GitHub project, iteration and parent issue to graph.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Box, FormControl } from "@chakra-ui/react";
import { CreatableSelect, Select } from "chakra-react-select";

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
  pickerSelectStyles,
  sortOptions,
  type Option,
} from "../../components/ScopePicker/options";
import {
  RootIssueSelect,
  useSelectRoot,
  type RootOption,
} from "../../components/ScopePicker/RootIssueSelect";
import {
  getIssueTitle,
  getParentIssues,
  getProject,
  getProjects,
  type ProjectDetails,
  type ProjectIteration,
  type ProjectSummary,
} from "./api";
import {
  formatIssueRef,
  formatProjectRef,
  parseIssueRef,
  parseProjectRef,
} from "./scope";

const DAY = 24 * 60 * 60 * 1000;

/** Whether today is in the iteration. */
function isCurrentIteration(
  { startDate, duration }: ProjectIteration,
  now = Date.now(),
) {
  const start = Date.parse(startDate);
  return start <= now && now < start + duration * DAY;
}

function toProjectOption({ ref, title, owner }: ProjectSummary): Option {
  return { label: `${title} (${owner})`, value: ref };
}

export default function GitHubScopePicker() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [project, setProject] = useState<ProjectDetails | null>(null);
  const [rootOptions, setRootOptions] = useState<RootOption[]>([]);
  const [chosenRoot, setChosenRoot] = useState<RootOption | null>(null);

  const APIKey = useAtomValue(APIKeyAtom);
  const { showClosedEpics } = useAtomValue(appSettingsAtom);
  const [container, saveContainer] = useAtom(containerAtom);
  const root = useAtomValue(rootAtom);
  const selectRoot = useSelectRoot();

  // Set on choosing another project, to keep the parent issue only if it's
  // one of the project's, once they're known.
  const checkRootRef = useRef(false);
  const rootRef = useRef(root);
  rootRef.current = root;
  const [iteration, saveIteration] = useAtom(iterationAtom);
  const setRootIssueTitle = useSetAtom(rootIssueTitleAtom);

  const projectOwner = parseProjectRef(container)?.owner;

  useEffect(() => {
    setRootIssueTitle(chosenRoot?.label ?? null);
  }, [chosenRoot, setRootIssueTitle]);

  useEffect(() => {
    if (isEmpty(APIKey)) {
      return;
    }

    const controller = new AbortController();

    getProjects(controller.signal)
      .then(setProjects)
      .catch((err) => {
        console.log("getProjects error", err);
        setProjects([]);
      });

    return () => controller.abort("getProjects");
  }, [APIKey]);

  useEffect(() => {
    setProject(null);

    if (isEmpty(APIKey) || isEmpty(container)) {
      return;
    }

    const controller = new AbortController();

    getProject(container, controller.signal)
      .then(setProject)
      .catch((err) => {
        console.log("getProject error", err);
      });

    return () => controller.abort("getProject");
  }, [APIKey, container]);

  useEffect(() => {
    setRootOptions([]);

    if (!project) {
      return;
    }

    const controller = new AbortController();

    getParentIssues(project.id, controller.signal)
      .then((parentIssues) => {
        if (checkRootRef.current) {
          checkRootRef.current = false;

          const chosenRoot = rootRef.current;
          if (
            chosenRoot &&
            !parentIssues.some(({ ref }) => ref === chosenRoot)
          ) {
            selectRoot("");
          }
        }

        setRootOptions(
          parentIssues
            .filter(({ isClosed }) => showClosedEpics || !isClosed)
            .map(({ ref, title }) => ({ label: title, value: ref }))
            .sort(sortOptions),
        );
      })
      .catch((err) => {
        console.log("getParentIssues error", err);
      });

    return () => controller.abort("getParentIssues");
  }, [project, showClosedEpics]);

  // An iteration that isn't the project's, e.g. after choosing another
  // project, can't be shown or cleared in its select, so clear it.
  useEffect(() => {
    if (
      project &&
      iteration &&
      !project.iterationField?.iterations.some(
        ({ title }) => title === iteration,
      )
    ) {
      saveIteration("");
    }
  }, [project, iteration, saveIteration]);

  // Show the chosen root issue's title, from the list, or else fetched.
  useEffect(() => {
    const listed = rootOptions.find(({ value }) => value === root);

    if (listed) {
      setChosenRoot(listed);
      return;
    }

    const rootRef = parseIssueRef(root);

    if (!rootRef || isEmpty(APIKey)) {
      setChosenRoot(null);
      return;
    }

    setChosenRoot((chosen) =>
      chosen?.value === root ? chosen : { label: root, value: root },
    );

    const controller = new AbortController();

    getIssueTitle(rootRef, controller.signal)
      .then((title) => {
        if (title) {
          setChosenRoot({ label: title, value: root });
        }
      })
      .catch((err) => {
        console.log("getIssueTitle error", err);
      });

    return () => controller.abort("getIssueTitle");
  }, [APIKey, root, rootOptions]);

  function chooseProject(projectRef: string) {
    if (projectRef === container) return;

    checkRootRef.current = true;
    saveContainer(projectRef);
  }

  const projectOptions = useMemo(
    () =>
      projects
        .filter(({ closed, ref }) => !closed || ref === container)
        .map(toProjectOption)
        .sort(sortOptions),
    [projects, container],
  );

  const chosenProject = container
    ? (projectOptions.find(({ value }) => value === container) ??
      (project
        ? { label: project.title, value: container }
        : { label: container, value: container }))
    : null;

  const iterationOptions: Option[] = (project?.iterationField?.iterations ?? [])
    .map((projectIteration) => ({
      label: isCurrentIteration(projectIteration)
        ? `${projectIteration.title} (current)`
        : projectIteration.title,
      value: projectIteration.title,
    }))
    .reverse();

  const chosenIteration =
    iterationOptions.find(({ value }) => value === iteration) ?? null;

  return (
    <>
      <FormControl>
        <Box w="200px">
          <CreatableSelect
            options={projectOptions}
            value={chosenProject}
            placeholder="Project..."
            chakraStyles={pickerSelectStyles}
            noOptionsMessage={() =>
              "Enter a project as owner/number, or its URL"
            }
            isValidNewOption={(input) => !!parseProjectRef(input)}
            formatCreateLabel={(input) =>
              `Use project ${formatProjectRef(parseProjectRef(input)!)}`
            }
            onCreateOption={(input) => {
              chooseProject(formatProjectRef(parseProjectRef(input)!));
            }}
            onChange={(option) => {
              if (!option) return;
              chooseProject(option.value);
            }}
          />
        </Box>
      </FormControl>
      {!!iterationOptions.length && (
        <FormControl>
          <Box w="200px">
            <Select
              options={iterationOptions}
              value={chosenIteration}
              placeholder="Iteration..."
              chakraStyles={pickerSelectStyles}
              isClearable
              onChange={(option) => {
                saveIteration(option?.value ?? "");
              }}
            />
          </Box>
        </FormControl>
      )}
      <RootIssueSelect
        options={rootOptions}
        chosen={chosenRoot}
        setChosen={setChosenRoot}
        placeholder="Parent issue..."
        inputHint="Enter an issue as owner/repo#number, repo#number, or its URL"
        parseInput={(input) => {
          const issueRef = parseIssueRef(input, projectOwner);
          return issueRef ? formatIssueRef(issueRef) : null;
        }}
        formatRoot={(root) => root}
      />
    </>
  );
}
