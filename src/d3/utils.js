import {
  getArrowEndColor as getArrowEndColorForData,
  getNodeColor as getNodeColorForData,
  getNodeTextColor as getNodeTextColorForData,
} from "../graph/geometry";

export {
  getCombinedSprints,
  getContrastingTextColor,
  getIntersection,
  getRectDimensions,
  roundToGrid,
  toFixedDecimalPlaces,
} from "../graph/geometry";

// Wrappers taking d3-dag nodes, for the legacy d3 renderer.
export function getNodeColor(target, pipelineColors, colorMap) {
  return getNodeColorForData(target.data, pipelineColors, colorMap);
}

export function getNodeTextColor(node, pipelineColors, colorMap) {
  return getNodeTextColorForData(node.data, pipelineColors, colorMap);
}

export function getArrowEndColor(source, target, pipelineColors, colorMap) {
  return getArrowEndColorForData(
    source.data,
    target.data,
    pipelineColors,
    colorMap,
  );
}
