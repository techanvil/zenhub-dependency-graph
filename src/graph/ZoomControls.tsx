import {
  ButtonGroup,
  IconButton,
  Tooltip,
  useColorModeValue,
} from "@chakra-ui/react";

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

const zoomInPath = "M8 2v12M2 8h12";
const zoomOutPath = "M2 8h12";
const fitPath = "M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4";

interface ZoomControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}

export function ZoomControls({
  onZoomIn,
  onZoomOut,
  onFit,
}: ZoomControlsProps) {
  const bg = useColorModeValue("white", "gray.800");

  return (
    <ButtonGroup
      size="sm"
      isAttached
      variant="outline"
      orientation="vertical"
      position="absolute"
      right="16px"
      bottom="16px"
      bg={bg}
      boxShadow="md"
      borderRadius="md"
    >
      <Tooltip label="Zoom in" placement="left">
        <IconButton
          aria-label="Zoom in"
          icon={<Icon d={zoomInPath} />}
          onClick={onZoomIn}
        />
      </Tooltip>
      <Tooltip label="Zoom out" placement="left">
        <IconButton
          aria-label="Zoom out"
          icon={<Icon d={zoomOutPath} />}
          onClick={onZoomOut}
        />
      </Tooltip>
      <Tooltip label="Fit to view" placement="left">
        <IconButton
          aria-label="Fit to view"
          icon={<Icon d={fitPath} />}
          onClick={onFit}
        />
      </Tooltip>
    </ButtonGroup>
  );
}
