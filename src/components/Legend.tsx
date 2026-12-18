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
  hiddenStatusesAtom,
  providerMetaAtom,
  statusColorsAtom,
} from "../store/atoms";
import type { ProviderTerms } from "../providers/types";

/** The label for an additional colour, in the provider's terms. */
function getAdditionalColorLabel(key: string, terms: ProviderTerms) {
  return key === CHOSEN_ITERATION_COLOR_KEY
    ? `Selected ${terms.iteration}`
    : key;
}

interface LegendItemProps {
  label: string;
  /** The key the colour is saved by, if not the label. */
  colorKey?: string;
  color: string;
  colors: Record<string, string>;
  isSolo?: boolean;
  saveColors: (colors: Record<string, string>) => void;
  terms: ProviderTerms;
  /** Only given for items that can be hidden. */
  isHidden?: boolean;
  saveIsHidden?: (isHidden: boolean, isCtrlPressed: boolean) => void;
}

function LegendItem({
  label,
  colorKey,
  color,
  colors,
  isSolo,
  saveColors,
  terms,
  isHidden,
  saveIsHidden,
}: LegendItemProps) {
  const { isOpen, onToggle, onClose } = useDisclosure();

  const [hex, setHex] = useState(color);

  return (
    <Flex align="center" my={2}>
      <Popover placement="bottom-end" isOpen={isOpen} onClose={onClose} isLazy>
        <PopoverTrigger>
          <Box
            w="20px"
            h="20px"
            bg={color}
            borderRadius="md"
            cursor="pointer"
            mr={2}
            _hover={{
              opacity: 0.7,
            }}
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
                    saveColors({
                      ...colors,
                      [colorKey ?? label]: hex,
                    });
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
  const { terms, defaultStatusColors } = useAtomValue(providerMetaAtom);
  const [statusColors, saveStatusColors] = useAtom(statusColorsAtom);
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

  const statusColorItems = Object.entries(statusColors);

  const colorsAreCustomised = !(
    deepEquals(statusColors, defaultStatusColors) &&
    deepEquals(additionalColors, additionalColorDefaults)
  );

  return (
    <Flex direction="column">
      {statusColorItems.map(([label, color], index) => {
        const isSolo =
          !hiddenStatuses[label] &&
          Object.keys(hiddenStatuses).length ===
            Object.keys(statusColors).length - 1;

        return (
          <LegendItem
            key={index}
            label={label}
            color={color}
            colors={statusColors}
            isSolo={isSolo}
            saveColors={saveStatusColors}
            terms={terms}
            isHidden={!!hiddenStatuses[label]}
            saveIsHidden={(isHidden, isCtrlPressed) => {
              // TODO: hiddenStatuses could in fact be an array rather than an object.
              let newHidden = { ...hiddenStatuses };

              if (isCtrlPressed) {
                if (isSolo) {
                  newHidden = {};
                } else {
                  Object.keys(statusColors).forEach((status) => {
                    if (status === label) {
                      delete newHidden[status];
                    } else {
                      newHidden[status] = true;
                    }
                  });
                }
              } else {
                if (isHidden) {
                  delete newHidden[label];
                } else {
                  newHidden[label] = true;
                }
              }

              console.log("newHidden", newHidden);

              saveHiddenStatuses(newHidden);
            }}
          />
        );
      })}
      <hr />
      {
        // Iterate over the defaults to handle name changes.
        Object.keys(additionalColorDefaults).map((label, index) => {
          const color =
            additionalColors[label] || additionalColorDefaults[label];
          return (
            <LegendItem
              key={index}
              label={getAdditionalColorLabel(label, terms)}
              colorKey={label}
              color={color}
              colors={additionalColors}
              saveColors={saveAdditionalColors}
              terms={terms}
            />
          );
        })
      }
      {Object.keys(hiddenStatuses).length > 0 && (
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
              defaults. This cannot be undone.
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={resetCancelRef} onClick={onResetClose}>
                Cancel
              </Button>
              <Button
                colorScheme="red"
                ml={3}
                onClick={() => {
                  saveStatusColors(defaultStatusColors);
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
