import { useAtom, useAtomValue } from "jotai";

import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogContent,
  AlertDialogOverlay,
  Box,
  Button,
  Flex,
  Popover,
  PopoverArrow,
  PopoverBody,
  PopoverCloseButton,
  PopoverContent,
  PopoverTrigger,
  Switch,
  Text,
  useDisclosure,
} from "@chakra-ui/react";

import { useRef, useState } from "react";
import Sketch from "@uiw/react-color-sketch";
import {
  additionalColorDefaults,
  CHOSEN_ITERATION_COLOR_KEY,
} from "../graph/constants";
import { deepEquals } from "../utils/common";
import {
  additionalColorsAtom,
  containerAtom,
  hiddenStatusesAtom,
  providerMetaAtom,
  statusColorOverridesAtom,
} from "../store/atoms";
import {
  defaultStatusColorsAtom,
  legendStatusesAtom,
  statusColorsAtom,
} from "../store/status-colors";
import type { ProviderTerms } from "../providers/types";

/** The label for an additional colour, in the provider's terms. */
function getAdditionalColorLabel(key: string, terms: ProviderTerms) {
  return key === CHOSEN_ITERATION_COLOR_KEY
    ? `Selected ${terms.iteration}`
    : key;
}

interface LegendItemProps {
  label: string;
  color: string;
  isSolo?: boolean;
  /** Not given for items whose colour can't be changed. */
  saveColor?: (color: string) => void;
  terms: ProviderTerms;
  /** Only given for items that can be hidden. */
  isHidden?: boolean;
  saveIsHidden?: (isHidden: boolean, isCtrlPressed: boolean) => void;
}

function LegendItem({
  label,
  color,
  isSolo,
  saveColor,
  terms,
  isHidden,
  saveIsHidden,
}: LegendItemProps) {
  const { isOpen, onToggle, onClose } = useDisclosure();

  const [hex, setHex] = useState(color);

  return (
    <Flex align="center" my={2}>
      <Popover
        placement="bottom-end"
        isOpen={isOpen && !!saveColor}
        onClose={onClose}
        isLazy
      >
        <PopoverTrigger>
          <Box
            w="20px"
            h="20px"
            bg={color}
            borderRadius="md"
            cursor={saveColor ? "pointer" : undefined}
            mr={2}
            _hover={saveColor && { opacity: 0.7 }}
            onClick={onToggle}
          ></Box>
        </PopoverTrigger>
        <PopoverContent>
          <PopoverArrow />
          <PopoverCloseButton />
          {/* <PopoverHeader>Foo</PopoverHeader> */}
          <PopoverBody>
            <div>
              <Sketch
                style={{ marginLeft: 20 }}
                color={hex}
                disableAlpha
                onChange={(color) => {
                  setHex(color.hex);
                }}
              />
              <Box pt={2}>
                <Button
                  colorScheme="blue"
                  mr={3}
                  onClick={() => {
                    saveColor?.(hex);
                    onClose();
                  }}
                >
                  Save
                </Button>
                <Button variant="ghost" onClick={onClose}>
                  Close
                </Button>
              </Box>
            </div>
          </PopoverBody>
        </PopoverContent>
      </Popover>
      <Text pr={3} mr="auto">
        {label}
      </Text>
      {isHidden !== undefined && (
        <Switch
          title={
            isSolo
              ? `Ctrl+click to show all ${terms.statuses}`
              : `Ctrl+click to solo this ${terms.status}`
          }
          // The switch shows the visible state, so we need to invert isHidden.
          isChecked={!isHidden}
          onChange={(e) => {
            const isCtrlPressed = !!(e.nativeEvent as MouseEvent).ctrlKey;
            saveIsHidden?.(isHidden, isCtrlPressed);
          }}
        />
      )}
    </Flex>
  );
}

export function Legend() {
  const { terms } = useAtomValue(providerMetaAtom);
  const container = useAtomValue(containerAtom);
  const statuses = useAtomValue(legendStatusesAtom);
  const statusColors = useAtomValue(statusColorsAtom);
  const defaultStatusColors = useAtomValue(defaultStatusColorsAtom);
  const [statusColorOverrides, saveStatusColorOverrides] = useAtom(
    statusColorOverridesAtom,
  );
  const [additionalColors, saveAdditionalColors] =
    useAtom(additionalColorsAtom);
  const [hiddenStatuses, saveHiddenStatuses] = useAtom(hiddenStatusesAtom);

  const {
    isOpen: isResetOpen,
    onOpen: onResetOpen,
    onClose: onResetClose,
  } = useDisclosure();
  const resetCancelRef = useRef<HTMLButtonElement>(null);

  const {
    isOpen: isUnhideOpen,
    onOpen: onUnhideOpen,
    onClose: onUnhideClose,
  } = useDisclosure();
  const unhideCancelRef = useRef<HTMLButtonElement>(null);

  // Status colours and visibility are kept for each container, as their
  // statuses differ.
  const canSaveStatuses = !!container;

  const hiddenCount = statuses.filter(
    (status) => hiddenStatuses[status],
  ).length;

  const colorsAreCustomised = !(
    statuses.every(
      (status) => statusColors[status] === defaultStatusColors[status],
    ) && deepEquals(additionalColors, additionalColorDefaults)
  );

  function saveStatusColor(status: string, color: string) {
    // Starts from the colours in use, so that saving the first colour for a
    // container keeps any that were kept for every container together.
    saveStatusColorOverrides({
      ...statusColorOverrides,
      [status]: color,
    });
  }

  function saveIsHidden(
    status: string,
    isHidden: boolean,
    isSolo: boolean,
    isCtrlPressed: boolean,
  ) {
    let newHidden = { ...hiddenStatuses };

    if (isCtrlPressed) {
      if (isSolo) {
        newHidden = {};
      } else {
        statuses.forEach((otherStatus) => {
          if (otherStatus === status) {
            delete newHidden[otherStatus];
          } else {
            newHidden[otherStatus] = true;
          }
        });
      }
    } else if (isHidden) {
      delete newHidden[status];
    } else {
      newHidden[status] = true;
    }

    saveHiddenStatuses(newHidden);
  }

  return (
    <Flex direction="column">
      {!canSaveStatuses && (
        <Text fontSize="sm" color="gray.500">
          Choose a {terms.container} to set its {terms.status} colours.
        </Text>
      )}
      {statuses.map((status) => {
        const isHidden = !!hiddenStatuses[status];
        const isSolo = !isHidden && hiddenCount === statuses.length - 1;

        return (
          <LegendItem
            key={status}
            label={status}
            color={statusColors[status]}
            terms={terms}
            isSolo={isSolo}
            saveColor={
              canSaveStatuses
                ? (color) => saveStatusColor(status, color)
                : undefined
            }
            isHidden={canSaveStatuses ? isHidden : undefined}
            saveIsHidden={(isHidden, isCtrlPressed) =>
              saveIsHidden(status, isHidden, isSolo, isCtrlPressed)
            }
          />
        );
      })}
      <hr />
      {
        // Iterate over the defaults to handle name changes.
        Object.keys(additionalColorDefaults).map((key) => {
          const color = additionalColors[key] || additionalColorDefaults[key];
          return (
            <LegendItem
              key={key}
              label={getAdditionalColorLabel(key, terms)}
              color={color}
              terms={terms}
              saveColor={(color) =>
                saveAdditionalColors({ ...additionalColors, [key]: color })
              }
            />
          );
        })
      }
      {hiddenCount > 0 && (
        <>
          <hr />
          <Button mt={2} size="sm" colorScheme="blue" onClick={onUnhideOpen}>
            Unhide all {terms.statuses}
          </Button>
        </>
      )}
      {colorsAreCustomised && (
        <>
          <hr />
          <Button mt={2} size="sm" colorScheme="blue" onClick={onResetOpen}>
            Reset colours
          </Button>
        </>
      )}

      <AlertDialog
        isOpen={isUnhideOpen}
        leastDestructiveRef={unhideCancelRef}
        onClose={onUnhideClose}
      >
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader>Unhide all {terms.statuses}</AlertDialogHeader>
            <AlertDialogBody>
              This will make all hidden {terms.statuses} visible again.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={unhideCancelRef} onClick={onUnhideClose}>
                Cancel
              </Button>
              <Button
                colorScheme="blue"
                ml={3}
                onClick={() => {
                  saveHiddenStatuses({});
                  onUnhideClose();
                }}
              >
                Unhide all
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>

      <AlertDialog
        isOpen={isResetOpen}
        leastDestructiveRef={resetCancelRef}
        onClose={onResetClose}
      >
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader>Reset colours</AlertDialogHeader>
            <AlertDialogBody>
              This will restore all {terms.status} and issue colours to their
              defaults
              {canSaveStatuses ? ` in this ${terms.container}` : ""}. This
              cannot be undone.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={resetCancelRef} onClick={onResetClose}>
                Cancel
              </Button>
              <Button
                colorScheme="red"
                ml={3}
                onClick={() => {
                  // Empty rather than null, so colours kept for every
                  // container together aren't used here either.
                  if (canSaveStatuses) {
                    saveStatusColorOverrides({});
                  }
                  saveAdditionalColors(additionalColorDefaults);
                  onResetClose();
                }}
              >
                Reset
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </Flex>
  );
}
