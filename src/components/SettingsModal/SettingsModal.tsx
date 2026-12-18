/**
 * External dependencies
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useAtom, useAtomValue } from "jotai";
import {
  Box,
  Button,
  FormControl,
  FormHelperText,
  HStack,
  Heading,
  Icon,
  Link,
  Input,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  FormLabel,
  Radio,
  RadioGroup,
  Switch,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Tooltip,
  useColorModeValue,
} from "@chakra-ui/react";
import { deepEquals } from "../../utils/common";
import { appSettingDefaults } from "../../constants";
import {
  APIKeyAtom,
  appSettingsAtom,
  colorModePreferenceAtom,
  providerMetaAtom,
  type ColorModePreference,
} from "../../store/atoms";
import { capitalize } from "../../utils/common";
import type { AppSettings } from "../../graph/types";

function InfoTooltip({ label }: { label: ReactNode }) {
  return (
    <Tooltip label={label} placement="top" hasArrow>
      <Icon
        viewBox="0 0 24 24"
        boxSize="3.5"
        ml="1.5"
        mb="-0.5"
        opacity="0.5"
        cursor="help"
      >
        <circle
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="2"
          fill="none"
        />
        <line
          x1="12"
          y1="11"
          x2="12"
          y2="17"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="12" cy="7.5" r="1" fill="currentColor" />
      </Icon>
    </Tooltip>
  );
}

interface SettingRowProps {
  htmlFor?: string;
  label: ReactNode;
  description?: ReactNode;
  tooltip?: ReactNode;
  control: ReactNode;
}

function SettingRow({
  htmlFor,
  label,
  description,
  tooltip,
  control,
}: SettingRowProps) {
  const hoverBg = useColorModeValue("blackAlpha.50", "whiteAlpha.100");
  return (
    <FormControl
      display="flex"
      alignItems="center"
      justifyContent="space-between"
      gap="4"
      px="4"
      py="3"
      borderBottomWidth="1px"
      borderColor="inherit"
      _last={{ borderBottomWidth: 0 }}
      _hover={{ bg: hoverBg }}
      transition="background-color 0.15s ease"
    >
      <FormLabel
        htmlFor={htmlFor}
        m="0"
        flex="1"
        fontWeight="normal"
        cursor={htmlFor ? "pointer" : "default"}
      >
        <HStack spacing="0" display="inline-flex" alignItems="center">
          <span>{label}</span>
          {tooltip && <InfoTooltip label={tooltip} />}
        </HStack>
        {description && (
          <FormHelperText mt="0.5" fontSize="xs">
            {description}
          </FormHelperText>
        )}
      </FormLabel>
      <Box flexShrink={0}>{control}</Box>
    </FormControl>
  );
}

type BooleanSettingKey = {
  [K in keyof AppSettings]: AppSettings[K] extends boolean ? K : never;
}[keyof AppSettings];

interface SwitchSettingProps {
  label: ReactNode;
  description?: ReactNode;
  tooltip?: ReactNode;
  settingKey: BooleanSettingKey;
  settings: AppSettings;
  onChange: (settings: Partial<AppSettings>) => void;
}

function SwitchSetting({
  label,
  description,
  tooltip,
  settingKey,
  settings,
  onChange,
}: SwitchSettingProps) {
  const id = `switch-${settingKey}`;
  return (
    <SettingRow
      htmlFor={id}
      label={label}
      description={description}
      tooltip={tooltip}
      control={
        <Switch
          id={id}
          isChecked={settings[settingKey]}
          onChange={(e) => onChange({ [settingKey]: e.target.checked })}
        />
      }
    />
  );
}

function SettingsCard({ children }: { children: ReactNode }) {
  const cardBg = useColorModeValue("white", "whiteAlpha.50");
  return (
    <Box
      bg={cardBg}
      borderWidth="1px"
      borderColor="inherit"
      borderRadius="md"
      overflow="hidden"
    >
      {children}
    </Box>
  );
}

function SectionHeading({
  children,
  first,
}: {
  children: ReactNode;
  first?: boolean;
}) {
  return (
    <Heading
      size="xs"
      textTransform="uppercase"
      letterSpacing="wide"
      mb="2"
      mt={first ? "0" : "6"}
      opacity="0.6"
    >
      {children}
    </Heading>
  );
}

interface SettingsState {
  APIKey: string;
  appSettings: AppSettings;
}

export default function SettingsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [APIKey, saveAPIKey] = useAtom(APIKeyAtom);
  const { auth, terms } = useAtomValue(providerMetaAtom);
  const [appSettings, saveAppSettings] = useAtom(appSettingsAtom);
  const [colorModePreference, setColorModePreference] = useAtom(
    colorModePreferenceAtom,
  );

  // TODO: Clean this up.
  const appSettingsWithDefaults = useMemo(
    () => ({
      ...appSettingDefaults,
      ...appSettings,
    }),
    [appSettings],
  );

  const [settingsState, setSettingsState] = useState<SettingsState>({
    APIKey: "",
    appSettings: appSettingsWithDefaults,
  });

  useEffect(() => {
    setSettingsState({
      APIKey,
      appSettings: appSettingsWithDefaults,
    });
  }, [APIKey, appSettings, appSettingsWithDefaults]);

  const updateSettings = (newSettings: Partial<SettingsState>) => {
    setSettingsState({
      ...settingsState,
      ...newSettings,
    });
  };

  const updateAppSettings = (newAppSettings: Partial<AppSettings>) => {
    setSettingsState({
      ...settingsState,
      appSettings: {
        ...settingsState.appSettings,
        ...newAppSettings,
      },
    });
  };

  const s = settingsState.appSettings;

  return (
    <Modal
      isOpen={isOpen}
      size="lg"
      scrollBehavior="inside"
      onClose={() => {
        if (APIKey !== "") {
          onClose();
        }
      }}
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Settings</ModalHeader>
        {APIKey !== "" && <ModalCloseButton />}
        <ModalBody px="0" pb="0">
          <Tabs colorScheme="blue" isLazy>
            <TabList px="6">
              <Tab>Connection</Tab>
              <Tab>Display</Tab>
              <Tab>Canvas &amp; Export</Tab>
              <Tab>Advanced</Tab>
            </TabList>

            <TabPanels>
              {/* Connection */}
              <TabPanel>
                <SettingsCard>
                  <Box px="4" py="3">
                    <FormControl>
                      <FormLabel fontWeight="normal">{auth.label}</FormLabel>
                      <Input
                        placeholder="API Key"
                        value={settingsState.APIKey}
                        onChange={(e) => {
                          updateSettings({ APIKey: e.target.value });
                        }}
                      />
                      <FormHelperText>
                        To generate your Personal API Key, go to the{" "}
                        <Link href={auth.helpUrl} isExternal color="teal.500">
                          {auth.helpLabel}
                        </Link>
                        .
                      </FormHelperText>
                    </FormControl>
                  </Box>
                </SettingsCard>
              </TabPanel>

              {/* Display */}
              <TabPanel>
                <SectionHeading first>Appearance</SectionHeading>
                <SettingsCard>
                  <SettingRow
                    label="Theme"
                    description="Takes effect immediately"
                    control={
                      <RadioGroup
                        value={colorModePreference}
                        onChange={(value) =>
                          setColorModePreference(value as ColorModePreference)
                        }
                      >
                        <HStack spacing="4">
                          <Radio value="light">Light</Radio>
                          <Radio value="dark">Dark</Radio>
                          <Radio value="system">System</Radio>
                        </HStack>
                      </RadioGroup>
                    }
                  />
                </SettingsCard>

                <SectionHeading>Graph contents</SectionHeading>
                <SettingsCard>
                  <SwitchSetting
                    label={`Show non-${terms.root} issues`}
                    tooltip={`Include issues that aren't part of the current ${terms.root} but are connected to it through dependencies.`}
                    settingKey="showNonEpicIssues"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label="Show self-contained issues"
                    tooltip="Issues that neither block nor are blocked by any other issues — they appear as isolated nodes with no connections in the graph."
                    settingKey="showSelfContainedIssues"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label={`Show closed ${terms.roots}`}
                    tooltip={`Include ${terms.roots} that have been closed in the ${terms.root} selector. When off, only open ${terms.roots} are listed.`}
                    settingKey="showClosedEpics"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                </SettingsCard>

                <SectionHeading>Issue card details</SectionHeading>
                <SettingsCard>
                  <SwitchSetting
                    label="Show issue details"
                    tooltip="Render larger issue cards with extra detail instead of compact cards."
                    settingKey="showIssueDetails"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label="Show issue estimates"
                    tooltip="Display each issue's story-point estimate on its card."
                    settingKey="showIssueEstimates"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label={`Show issue ${terms.iterations}`}
                    tooltip={`Display the ${terms.iteration} each issue belongs to on its card.`}
                    settingKey="showIssueSprints"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label="Show issue previews"
                    tooltip="Show an info icon when hovering an issue card; click it to open a popup preview of the issue."
                    settingKey="showIssuePreviews"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                </SettingsCard>
              </TabPanel>

              {/* Canvas & Export */}
              <TabPanel>
                <SectionHeading first>Canvas &amp; interaction</SectionHeading>
                <SettingsCard>
                  <SwitchSetting
                    label="Show grid"
                    tooltip="Display a background grid on the canvas."
                    settingKey="showGrid"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label="Snap to grid"
                    tooltip="Snap issue cards to the grid when dragging them."
                    settingKey="snapToGrid"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label="Highlight blocked &amp; blocking issues"
                    tooltip="On hover, emphasize an issue's blocking and blocked relationships and dim unrelated issues."
                    settingKey="highlightRelatedIssues"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label="Animate graph changes"
                    tooltip={`Animate the switch from one ${terms.root}'s graph to the next, and show dependencies flowing while a graph loads.`}
                    settingKey="animateGraphChanges"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                </SettingsCard>

                <SectionHeading>Export</SectionHeading>
                <SettingsCard>
                  <SwitchSetting
                    label="Include background when exporting graph"
                    tooltip="Include the canvas background color in exported images instead of a transparent background."
                    settingKey="includeBackgroundWhenExporting"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                </SettingsCard>
              </TabPanel>

              {/* Advanced */}
              <TabPanel>
                <SettingsCard>
                  <SwitchSetting
                    label={`Show non-${terms.root} blocked issues`}
                    description="Recommended to leave this off"
                    tooltip={`${capitalize(`non-${terms.root}`)} issues are issues that aren't part of the current ${terms.root} but are connected to it through dependencies. By default only those that block the ${terms.root}'s issues are shown; enable this to also include ones that are blocked by them. May significantly increase graph size.`}
                    settingKey="showNonEpicBlockedIssues"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                  <SwitchSetting
                    label="Show ancestor dependencies"
                    description="Recommended to leave this off"
                    tooltip="Draw dependency links inherited from ancestor issues, not just direct ones. This can add a lot of extra edges and overcomplicate the graph, making it harder to read."
                    settingKey="showAncestorDependencies"
                    settings={s}
                    onChange={updateAppSettings}
                  />
                </SettingsCard>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </ModalBody>

        <ModalFooter>
          <Button
            colorScheme="blue"
            mr={3}
            onClick={() => {
              saveAPIKey(settingsState.APIKey);
              saveAppSettings(settingsState.appSettings);

              if (settingsState.APIKey !== "") {
                onClose();
              }
            }}
            disabled={deepEquals(settingsState, {
              APIKey,
              appSettings: appSettingsWithDefaults,
            })}
          >
            Save
          </Button>
          {APIKey !== "" && (
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
