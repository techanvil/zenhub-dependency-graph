/**
 * External dependencies
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { SelectInstance } from "chakra-react-select";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Box,
  Button,
  Container,
  FormControl,
  Heading,
  HStack,
  Menu,
  MenuButton,
  MenuDivider,
  MenuItem,
  MenuList,
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  Tag,
  TagCloseButton,
  TagLabel,
  Text,
  useColorModeValue,
  useDisclosure,
  useToast,
  VStack,
  Wrap,
  WrapItem,
} from "@chakra-ui/react";
import { Select } from "chakra-react-select";

/**
 * Internal dependencies
 */
import { capitalize } from "../../utils/common";
import {
  activePaneAtom,
  appSettingsAtom,
  baselineGraphDataAtom,
  containerAtom,
  coordinateOverridesAtom,
  currentGraphDataAtom,
  externalIssuesAtom,
  focusedIssueIdAtom,
  hiddenIssuesAtom,
  iterationAtom,
  PANES,
  type Pane,
  providerIdAtom,
  rootAtom,
  rootIssueTitleAtom,
  selfContainedIssuesAtom,
} from "../../store/atoms";
import { copyPNG, downloadSVG } from "../../utils/svg";
import {
  applyPendingDependencyOps,
  computePendingDependencyOps,
} from "../../data/dependency-changes";
import { providers, useProvider } from "../../providers";
import { isProviderId } from "../../providers/meta";
import type { Option } from "../ScopePicker/options";
import type { AppAuthentication, AppPanel } from "../../app-types";
import type { GraphData, GraphNodeData } from "../../graph/types";

function pluralise(count: number, singular: string, plural: string) {
  return count === 1 ? singular : plural;
}

function getOpenIssueCount(issues: readonly GraphNodeData[]) {
  return issues.filter(({ isClosed }) => !isClosed).length;
}

function usePageTitle(title: string) {
  useEffect(() => {
    if (title) {
      document.title = title;
    }
  }, [title]);
}

interface HeaderProps {
  onAPIKeyModalOpen?: () => void;
  authentication?: AppAuthentication;
  panel?: AppPanel;
}

export default function Header({
  onAPIKeyModalOpen = () => {},
  authentication,
  panel,
}: HeaderProps) {
  const provider = useProvider();
  const { terms } = provider;
  const rootIssueTitle = useAtomValue(rootIssueTitleAtom);

  const externalIssues = useAtomValue(externalIssuesAtom);
  const selfContainedIssues = useAtomValue(selfContainedIssuesAtom);
  const hiddenIssues = useAtomValue(hiddenIssuesAtom);
  const [activePane, setActivePane] = useAtom(activePaneAtom);

  const appSettings = useAtomValue(appSettingsAtom);
  const baselineGraphData = useAtomValue(baselineGraphDataAtom);
  const currentGraphData = useAtomValue(currentGraphDataAtom);
  const setBaselineGraphData = useSetAtom(baselineGraphDataAtom);

  const [coordinateOverrides, saveCoordinateOverrides] = useAtom(
    coordinateOverridesAtom,
  );

  const toast = useToast();
  const [isApplyingChanges, setIsApplyingChanges] = useState(false);

  const {
    isOpen: isResetLayoutOpen,
    onOpen: onResetLayoutOpen,
    onClose: onResetLayoutClose,
  } = useDisclosure();
  const resetLayoutCancelRef = useRef<HTMLButtonElement>(null);

  const {
    isOpen: isFlushCacheOpen,
    onOpen: onFlushCacheOpen,
    onClose: onFlushCacheClose,
  } = useDisclosure();
  const flushCacheCancelRef = useRef<HTMLButtonElement>(null);

  const {
    isOpen: isFindIssueOpen,
    onOpen: onFindIssueOpen,
    onClose: onFindIssueClose,
  } = useDisclosure();

  const hasGraphData = !!currentGraphData?.length;
  const [focusedIssueId, setFocusedIssueId] = useAtom(focusedIssueIdAtom);

  // Ctrl-F opens the issue search in place of the browser's find, as the graph
  // is an SVG that the browser's find can't navigate. Escape closes the search,
  // or clears the found issue's highlight when the search isn't open.
  useEffect(() => {
    if (!hasGraphData) {
      return;
    }

    function onKeyDown(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        onFindIssueOpen();
        return;
      }

      // Other dialogs stop Escape propagating, so this won't also clear the
      // highlight when Escape is used to close them.
      if (e.key === "Escape") {
        if (isFindIssueOpen) {
          onFindIssueClose();
        } else {
          setFocusedIssueId(null);
        }
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    hasGraphData,
    isFindIssueOpen,
    onFindIssueOpen,
    onFindIssueClose,
    setFocusedIssueId,
  ]);

  // Both hold every dependency, whether or not ancestor dependencies are
  // shown, so the pending changes are only the edits actually made.
  const { ops: pendingOps } = computePendingDependencyOps(
    baselineGraphData,
    currentGraphData,
  );

  function setPane(pane: Pane) {
    const newPane = activePane === pane ? PANES.NONE : pane;
    setActivePane(newPane);
  }

  usePageTitle(
    rootIssueTitle
      ? `${capitalize(terms.root)}: ${rootIssueTitle} - ZDG`
      : "ZDG",
  );

  async function onApplyChanges() {
    if (isApplyingChanges) return;
    if (!pendingOps.length) return;
    if (!baselineGraphData?.length || !currentGraphData?.length) return;

    setIsApplyingChanges(true);
    try {
      const { nextBaseline, appliedCount, totalCount } =
        await applyPendingDependencyOps({
          baseline: baselineGraphData,
          current: currentGraphData,
          ops: pendingOps,
          writer: provider.dependencies,
        });

      // Clear pending by treating the now-applied graph as baseline.
      // (We use the updated baseline derived from applied operations, so retries don't re-send.)
      setBaselineGraphData(nextBaseline);

      toast({
        title: "Applied changes",
        description:
          appliedCount === totalCount
            ? `Applied ${appliedCount} dependency change${
                appliedCount === 1 ? "" : "s"
              }.`
            : `Applied ${appliedCount}/${totalCount} changes.`,
        status: "success",
        duration: 4000,
        isClosable: true,
      });
    } catch (err) {
      // Stop on first failure; keep remaining changes pending.
      const error = err as { message?: string; nextBaseline?: GraphData };
      if (error?.nextBaseline) {
        setBaselineGraphData(error.nextBaseline);
      }

      toast({
        title: "Failed to apply changes",
        description:
          error?.message || "An error occurred while applying changes.",
        status: "error",
        duration: 8000,
        isClosable: true,
      });
    } finally {
      setIsApplyingChanges(false);
    }
  }

  return (
    <>
      <Box as="section" h="var(--header-height)">
        <Box
          as="nav"
          bg="bg-surface"
          boxShadow={useColorModeValue("sm", "sm-dark")}
        >
          <Container py={{ base: "4", lg: "5" }} maxW="100%">
            <Wrap justify="space-between" overflow="visible">
              <WrapItem alignItems="center">
                <Heading
                  as="h4"
                  size="md"
                  title={`${provider.name} Dependency Graph`}
                >
                  ZDG
                </Heading>
              </WrapItem>
              <HStack>
                <ProviderSelect />
                <provider.ScopePicker />
              </HStack>
              <WrapItem
                alignItems="center"
                maxH="36px" // Hack to avoid expanding the header height
                overflow="visible" // when there are three lines of text.
              >
                <VStack spacing="0">
                  {!appSettings.showNonEpicIssues &&
                    !!externalIssues?.length && (
                      <Text color="tomato" fontSize="small">
                        <b>{externalIssues.length}</b> non-{terms.root}{" "}
                        {pluralise(externalIssues.length, "issue", "issues")}{" "}
                        hidden (<b>{getOpenIssueCount(externalIssues)}</b> open)
                      </Text>
                    )}
                  {!appSettings.showSelfContainedIssues &&
                    !!selfContainedIssues?.length && (
                      <Text color="tomato" fontSize="small">
                        <b>{selfContainedIssues.length}</b> self-contained{" "}
                        {pluralise(
                          selfContainedIssues.length,
                          "issue",
                          "issues",
                        )}{" "}
                        hidden (<b>{getOpenIssueCount(selfContainedIssues)}</b>{" "}
                        open)
                      </Text>
                    )}
                  {!!hiddenIssues?.length && (
                    <Text color="tomato" fontSize="small">
                      <b>{hiddenIssues.length}</b>{" "}
                      {pluralise(hiddenIssues.length, "issue", "issues")} hidden
                      by {terms.status} (
                      <b>{getOpenIssueCount(hiddenIssues)}</b> open)
                    </Text>
                  )}
                </VStack>
              </WrapItem>
              {focusedIssueId && (
                <FoundIssueTag
                  issueId={focusedIssueId}
                  onClear={() => setFocusedIssueId(null)}
                />
              )}
              <WrapItem>
                {/* <Button colorScheme="blue" mr={3} onClick={onAPIKeyModalOpen}>
                  Settings
                </Button> */}
                {pendingOps.length > 0 && (
                  <Button
                    colorScheme="green"
                    mr={3}
                    onClick={onApplyChanges}
                    isDisabled={isApplyingChanges}
                    isLoading={isApplyingChanges}
                    loadingText="Applying"
                    title={`Apply ${pendingOps.length} pending dependency change${
                      pendingOps.length === 1 ? "" : "s"
                    }`}
                  >
                    Apply Changes
                    {pendingOps.length ? ` (${pendingOps.length})` : ""}
                  </Button>
                )}
                <Button
                  colorScheme="blue"
                  mr={3}
                  onClick={() => setPane(PANES.LEGEND)}
                >
                  Legend
                </Button>
                {panel && (
                  <Button
                    colorScheme="blue"
                    mr={3}
                    onClick={() => setPane(PANES.EXTERNAL)}
                  >
                    {panel.buttonTitle}
                  </Button>
                )}
                <Menu>
                  <MenuButton as={Button} colorScheme="blue">
                    {/*rightIcon={<ChevronDownIcon />}> */}
                    Menu
                  </MenuButton>
                  <MenuList>
                    {authentication && (
                      <AuthenticationMenuItem authentication={authentication} />
                    )}
                    <MenuItem onClick={onAPIKeyModalOpen}>Settings</MenuItem>
                    <MenuDivider />
                    {hasGraphData && (
                      <>
                        <MenuItem onClick={onFindIssueOpen} command="Ctrl+F">
                          Find issue
                        </MenuItem>
                        <MenuDivider />
                      </>
                    )}
                    <MenuItem
                      onClick={() =>
                        downloadSVG(rootIssueTitle ?? "", {
                          includeBackground:
                            appSettings.includeBackgroundWhenExporting,
                        })
                      }
                    >
                      Download (SVG)
                    </MenuItem>
                    <MenuItem
                      onClick={() =>
                        copyPNG({
                          includeBackground:
                            appSettings.includeBackgroundWhenExporting,
                        })
                      }
                    >
                      Copy to clipboard (PNG)
                    </MenuItem>
                    <MenuDivider />
                    {Object.keys(coordinateOverrides || {}).length > 0 && (
                      <MenuItem onClick={onResetLayoutOpen}>
                        Reset layout
                      </MenuItem>
                    )}
                    <MenuItem onClick={onFlushCacheOpen}>Flush cache</MenuItem>
                  </MenuList>
                </Menu>
              </WrapItem>
            </Wrap>
          </Container>
        </Box>
      </Box>

      <FindIssueModal isOpen={isFindIssueOpen} onClose={onFindIssueClose} />

      <AlertDialog
        isOpen={isResetLayoutOpen}
        leastDestructiveRef={resetLayoutCancelRef}
        onClose={onResetLayoutClose}
      >
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader>Reset layout</AlertDialogHeader>
            <AlertDialogBody>
              This will reset the {terms.root} layout to its default positions.
              Any manual positioning will be lost.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={resetLayoutCancelRef} onClick={onResetLayoutClose}>
                Cancel
              </Button>
              <Button
                colorScheme="red"
                ml={3}
                onClick={() => {
                  saveCoordinateOverrides(null);
                  onResetLayoutClose();
                }}
              >
                Reset
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>

      <AlertDialog
        isOpen={isFlushCacheOpen}
        leastDestructiveRef={flushCacheCancelRef}
        onClose={onFlushCacheClose}
      >
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader>Flush cache</AlertDialogHeader>
            <AlertDialogBody>
              This will clear all cached graph data. The next graph load will
              make fresh requests to the {provider.name} API.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={flushCacheCancelRef} onClick={onFlushCacheClose}>
                Cancel
              </Button>
              <Button
                colorScheme="blue"
                ml={3}
                onClick={() => {
                  provider.clearCache();
                  onFlushCacheClose();
                }}
              >
                Flush cache
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </>
  );
}

function AuthenticationMenuItem({
  authentication,
}: {
  authentication?: AppAuthentication;
}) {
  if (!authentication) {
    return null;
  }

  if (authentication.session) {
    return (
      <MenuItem onClick={() => authentication.signOut()}>
        <img
          style={{
            width: "2em",
            height: "2em",
            marginRight: "0.5em",
            borderRadius: "50%",
          }}
          src={authentication.session.user?.image ?? undefined}
          alt={authentication.session.user?.name ?? undefined}
        />
        {authentication.signOutLabel || "Sign out"}
      </MenuItem>
    );
  }

  return (
    <MenuItem onClick={authentication.signIn}>
      {authentication.signInLabel || "Sign in"}
    </MenuItem>
  );
}

function FoundIssueTag({
  issueId,
  onClear,
}: {
  issueId: string;
  onClear: () => void;
}) {
  const currentGraphData = useAtomValue(currentGraphDataAtom);
  const issue = currentGraphData?.find(({ id }) => id === issueId);
  const label = issue ? `${issue.displayId} ${issue.title}` : issueId;

  return (
    <WrapItem alignItems="center">
      <Tag colorScheme="orange" borderRadius="full" maxW="260px" title={label}>
        <TagLabel>Found: {label}</TagLabel>
        <TagCloseButton title="Clear highlight (Esc)" onClick={onClear} />
      </Tag>
    </WrapItem>
  );
}

function FindIssueModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const currentGraphData = useAtomValue(currentGraphDataAtom);
  const [focusedIssueId, setFocusedIssueId] = useAtom(focusedIssueIdAtom);
  const selectRef = useRef<SelectInstance<Option, false>>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const options = useMemo(
    () =>
      (currentGraphData || []).map(({ id, displayId, title }) => ({
        value: id,
        label: `${displayId} ${title}`,
      })),
    [currentGraphData],
  );

  const chosenOption =
    options.find(({ value }) => value === focusedIssueId) || null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} initialFocusRef={selectRef}>
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Find issue</ModalHeader>
        <ModalBody pb={6}>
          <Select
            ref={selectRef}
            isClearable
            openMenuOnFocus
            onMenuOpen={() => setIsMenuOpen(true)}
            onMenuClose={() => setIsMenuOpen(false)}
            onKeyDown={(e) => {
              // Let Escape close only the dropdown while it's open, rather than
              // also bubbling up and closing the popup.
              if (e.key === "Escape" && isMenuOpen) {
                e.stopPropagation();
              }
            }}
            options={options}
            value={chosenOption}
            placeholder="Find issue..."
            onChange={(option) => {
              setFocusedIssueId(option ? option.value : null);
              if (option) {
                onClose();
              }
            }}
          />
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}

/**
 * Chooses the service to graph issues from. Only shown when there's a choice.
 */
function ProviderSelect() {
  const [providerId, saveProviderId] = useAtom(providerIdAtom);
  const saveContainer = useSetAtom(containerAtom);
  const saveRoot = useSetAtom(rootAtom);
  const saveIteration = useSetAtom(iterationAtom);

  const options: Option[] = Object.values(providers).map(({ id, name }) => ({
    label: name,
    value: id,
  }));

  if (options.length < 2) {
    return null;
  }

  return (
    <FormControl>
      <Box w="140px">
        <Select
          options={options}
          value={options.find(({ value }) => value === providerId)}
          onChange={(option) => {
            if (!option || !isProviderId(option.value)) return;
            if (option.value === providerId) return;

            // What's chosen in one service means nothing in another.
            saveContainer("");
            saveRoot("");
            saveIteration("");
            saveProviderId(option.value);
          }}
        />
      </Box>
    </FormControl>
  );
}
