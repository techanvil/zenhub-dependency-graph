/**
 * External dependencies
 */
import React, { useEffect } from "react";
import { useAtomValue } from "jotai";
import { Provider } from "jotai";
import {
  Box,
  ChakraProvider,
  extendTheme,
  Flex,
  Link,
  useDisclosure,
} from "@chakra-ui/react";

/**
 * Internal dependencies
 */
import Header from "./components/Header/Header";
import SettingsModal from "./components/SettingsModal/SettingsModal";
import SVG from "./components/SVG/SVG";
import Panel from "./Panel";
import {
  APIKeyAtom,
  providerMetaAtom,
  undoCoordinateOverridesAtom,
  store,
} from "./store/atoms";
import type { AppAuthentication, AppPanel } from "./app-types";
import { useColorModeSync } from "./hooks/useColorModeSync";
import { useContainerStatuses } from "./hooks/useContainerStatuses";
import { useSyncScopedParameters } from "./hooks/useSyncScopedParameters";

// Responsive popover styling. See https://github.com/chakra-ui/chakra-ui/issues/2609
export const theme = extendTheme({
  config: {
    initialColorMode: "system",
    useSystemColorMode: false,
  },
  styles: {
    global: (props: { colorMode: string }) => ({
      body: {
        // bg: props.colorMode === "dark" ? "gray.900" : "white",
        bg: props.colorMode === "dark" ? "#0d1117" : "white",
      },
    }),
  },
  components: {
    Popover: {
      variants: {
        responsive: {
          content: { width: "unset" },
          popper: {
            maxWidth: "unset",
            width: "unset",
          },
        },
      },
    },
  },
});

interface AppProps {
  // These optional props are provided for the chrysalis/Gemini integration,
  // See https://github.com/techanvil/chrysalis
  authentication?: AppAuthentication;
  panel?: AppPanel;
}

function AppContent({ authentication, panel }: AppProps) {
  useColorModeSync();
  useContainerStatuses();
  useSyncScopedParameters();

  const { isOpen, onOpen, onClose } = useDisclosure();

  const APIKey = useAtomValue(APIKeyAtom);
  const { auth } = useAtomValue(providerMetaAtom);

  const { undo, redo, canUndo, canRedo } = useAtomValue(
    undoCoordinateOverridesAtom,
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Ignore events triggered by inputs etc.
      if (event.target !== document.body) {
        return;
      }

      if (event.code === "KeyZ" && (event.ctrlKey || event.metaKey)) {
        if (event.shiftKey) {
          if (canRedo) {
            redo();
          }
        } else if (canUndo) {
          undo();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [canRedo, canUndo, redo, undo]);

  return (
    <Box>
      <Header
        onAPIKeyModalOpen={onOpen}
        authentication={authentication}
        panel={panel}
      />
      <Flex direction="row">
        <Box flex="1" id="graph-container">
          {APIKey ? (
            <SVG />
          ) : (
            <Box p={4}>
              <p>
                Please add your <strong>{auth.label}</strong> in{" "}
                {authentication ? (
                  <strong>User &gt; Settings</strong>
                ) : (
                  <strong>Settings</strong>
                )}
                .
              </p>
              <p>
                To generate your Personal API Key, go to the{" "}
                <Link href={auth.helpUrl} isExternal color="teal.500">
                  {auth.helpLabel}
                </Link>
                .
              </p>
            </Box>
          )}
        </Box>
        <Panel panel={panel} />
      </Flex>
      <SettingsModal isOpen={isOpen} onClose={onClose} />
    </Box>
  );
}

function App({ authentication, panel }: AppProps) {
  return (
    <Provider store={store}>
      <ChakraProvider theme={theme}>
        <AppContent authentication={authentication} panel={panel} />
      </ChakraProvider>
    </Provider>
  );
}

export default App;
