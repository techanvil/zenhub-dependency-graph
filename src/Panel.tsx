import { useEffect, useState } from "react";
import { useAtomValue } from "jotai";
import { Box } from "@chakra-ui/react";
import { activePaneAtom, PANES } from "./store/atoms";
import { displayedGraphDataAtom } from "./store/displayed-graph";
import { Legend } from "./components/Legend";
import type { AppPanel } from "./app-types";

export default function Panel({ panel }: { panel?: AppPanel }) {
  const activePane = useAtomValue(activePaneAtom);

  // if (activePane === PANES.NONE) {
  //   return null;
  // }

  return (
    <Box
      className="panel-scroll-wrapper"
      maxH="var(--main-height)"
      overflow="scroll"
      display={activePane === PANES.NONE ? "none" : "block"}
    >
      <Box p="1rem">
        {/* { activePane === PANES.SETTINGS && <Settings /> } */}
        {activePane === PANES.LEGEND && <Legend />}
        {panel && <ExternalPanel panel={panel} />}
      </Box>
    </Box>
  );
}

function ExternalPanel({ panel: { PanelComponent } }: { panel: AppPanel }) {
  const currentGraphData = useAtomValue(displayedGraphDataAtom);
  const activePane = useAtomValue(activePaneAtom);

  const [hasOpened, setHasOpened] = useState(false);

  useEffect(() => {
    if (activePane === PANES.EXTERNAL && !hasOpened) {
      setHasOpened(true);
    }
  }, [activePane, hasOpened]);

  console.log({
    activePane,
    hasOpened,
  });

  if (!hasOpened) {
    return null;
  }

  return (
    <Box display={activePane === PANES.EXTERNAL ? "block" : "none"}>
      <PanelComponent graphData={currentGraphData} />
    </Box>
  );
}
