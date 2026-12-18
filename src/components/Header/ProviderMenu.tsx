/**
 * The app's mark, with the provider issues are graphed from, which is chosen
 * here when there's more than one.
 */
import { useAtomValue, useSetAtom } from "jotai";
import {
  Button,
  HStack,
  Icon,
  Menu,
  MenuButton,
  MenuItemOption,
  MenuList,
  MenuOptionGroup,
  Text,
  type IconProps,
} from "@chakra-ui/react";

import { providers } from "../../providers";
import { isProviderId } from "../../providers/meta";
import { providerIdAtom, switchProviderAtom } from "../../store/atoms";

const APP_NAME = "Issue Dependency Graph";

/**
 * Four issues: one blocking two, which both block the last. The favicon
 * (public/favicon.svg) is the same, on a square.
 */
function GraphMark(props: IconProps) {
  return (
    <Icon viewBox="0 0 64 64" boxSize="6" aria-hidden="true" {...props}>
      <path
        d="M32 15 13 28M32 15l19 13M13 36l19 13M51 36 32 49"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <g fill="currentColor">
        <rect x="22" y="6" width="20" height="11" rx="3" />
        <rect x="3" y="26.5" width="20" height="11" rx="3" />
        <rect x="41" y="26.5" width="20" height="11" rx="3" />
        <rect x="22" y="47" width="20" height="11" rx="3" />
      </g>
    </Icon>
  );
}

function ChevronDown(props: IconProps) {
  return (
    <Icon viewBox="0 0 24 24" boxSize="4" aria-hidden="true" {...props}>
      <path
        d="m6 9 6 6 6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Icon>
  );
}

export default function ProviderMenu() {
  const providerId = useAtomValue(providerIdAtom);
  const switchProvider = useSetAtom(switchProviderAtom);
  const { name } = providers[providerId];
  const choices = Object.values(providers);

  const label = (
    <HStack spacing="2">
      <GraphMark color="blue.500" />
      <Text as="span" fontWeight="semibold">
        {name}
      </Text>
    </HStack>
  );

  if (choices.length < 2) {
    return (
      <HStack spacing="2" title={APP_NAME}>
        {label}
      </HStack>
    );
  }

  return (
    <Menu>
      <MenuButton
        as={Button}
        variant="ghost"
        px="2"
        rightIcon={<ChevronDown />}
        title={`${APP_NAME}: choose where issues come from`}
        aria-label={`${APP_NAME}, showing issues from ${name}. Choose where issues come from`}
      >
        {label}
      </MenuButton>
      <MenuList>
        <MenuOptionGroup
          type="radio"
          title="Issues from"
          value={providerId}
          onChange={(value) => {
            if (typeof value === "string" && isProviderId(value)) {
              switchProvider(value);
            }
          }}
        >
          {choices.map(({ id, name }) => (
            <MenuItemOption key={id} value={id}>
              {name}
            </MenuItemOption>
          ))}
        </MenuOptionGroup>
      </MenuList>
    </Menu>
  );
}
