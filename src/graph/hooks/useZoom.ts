import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  easeCubicInOut,
  select,
  zoom as d3Zoom,
  zoomIdentity,
  type ZoomBehavior,
  type ZoomTransform,
} from "d3";

// Relative to the zoom level that fits the graph, as svg-pan-zoom allowed.
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 10;
const BUTTON_ZOOM_FACTOR = 1.4;

// The most one wheel event may zoom, as a power of 2 (2^0.25 ≈ 1.19x).
const MAX_WHEEL_DELTA = 0.25;

/**
 * d3-zoom's default wheel delta, capped so that a single wheel event can't
 * zoom by more than `MAX_WHEEL_DELTA`.
 *
 * d3 multiplies the delta by 10 when Ctrl is held, to make trackpad pinches
 * (which arrive as Ctrl+wheel events with small deltas) feel responsive. A
 * mouse wheel's Ctrl+wheel events carry ~100px deltas, though, so each notch
 * zoomed by about 4x. Browsers also scale `deltaY` by the inverse of the page
 * zoom, so a zoomed-out page made each notch bigger still. Pinches send many
 * small deltas, which stay under the cap, so they're unaffected.
 */
function wheelDelta(event: WheelEvent) {
  const delta =
    -event.deltaY *
    (event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002) *
    (event.ctrlKey ? 10 : 1);

  return Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, delta));
}

// Elements that handle their own dragging, so modifier-drags starting on
// them mustn't pan.
const NO_PAN_SELECTOR =
  ".zdg-dependency-handle, .zdg-dependency-edge-handle, .zdg-dependency-edge-delete, .zdg-line-hit, .zdg-info-icon";

interface UseZoomOptions {
  contentWidth: number;
  contentHeight: number;
  /** Zoom state is kept while this stays the same, e.g. the epic. */
  resetKey: unknown;
  /** How long, in ms, to ease to the new fit when `resetKey` changes. */
  resetDuration?: number;
}

function getFitTransform(
  width: number,
  height: number,
  contentWidth: number,
  contentHeight: number,
) {
  if (!width || !height || !contentWidth || !contentHeight) {
    return { transform: zoomIdentity, scale: 1 };
  }

  const scale = Math.min(width / contentWidth, height / contentHeight);

  return {
    transform: zoomIdentity
      .translate(
        (width - contentWidth * scale) / 2,
        (height - contentHeight * scale) / 2,
      )
      .scale(scale),
    scale,
  };
}

/**
 * Pan and zoom for the graph `<svg>`, using d3-zoom for the maths and the
 * gestures. Render the returned `transform` on the viewport `<g>`.
 *
 * Until the user pans or zooms, the graph is kept fitted to the view. After
 * that, their view is kept across re-renders and resizes, until `resetKey`
 * changes or they press Fit.
 */
export function useZoom<T extends SVGSVGElement>({
  contentWidth,
  contentHeight,
  resetKey,
  resetDuration = 0,
}: UseZoomOptions) {
  const svgRef = useRef<T | null>(null);
  const [transform, setTransform] = useState<ZoomTransform>(zoomIdentity);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const hasInteractedRef = useRef(false);
  const resetKeyRef = useRef(resetKey);
  const resetDurationRef = useRef(resetDuration);
  resetDurationRef.current = resetDuration;
  const sizeRef = useRef(size);
  const contentRef = useRef({ contentWidth, contentHeight });
  contentRef.current = { contentWidth, contentHeight };
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const zoomBehavior: ZoomBehavior<T, unknown> = useMemo(
    () =>
      d3Zoom<T, unknown>()
        .wheelDelta(wheelDelta)
        .filter((event: any) => {
          if (event.type === "wheel" || event.type === "dblclick") {
            return true;
          }

          const target = event.target as Element;

          // Touch gestures pan and zoom as usual, except that one finger on
          // a node or a control that handles its own dragging drags that
          // instead. A second finger, wherever it lands, starts a pinch: d3
          // takes up every finger down, including one it didn't pan with.
          // (`useNodeDrag` gives up the node when that happens.)
          if (event.type.startsWith("touch")) {
            return (
              event.touches.length > 1 ||
              !target.closest?.(`${NO_PAN_SELECTOR}, .zdg-node`)
            );
          }

          if (
            event.button !== 0 ||
            !(event.altKey || event.shiftKey || event.ctrlKey)
          ) {
            // A plain drag lassoes, or drags a node.
            return false;
          }

          if (target.closest?.(NO_PAN_SELECTOR)) {
            return false;
          }

          // Alt or Shift-dragging a node moves it, but Ctrl-dragging pans.
          if (target.closest?.(".zdg-node")) {
            return event.ctrlKey;
          }

          return true;
        })
        .on("zoom", (event) => {
          if (event.sourceEvent) {
            hasInteractedRef.current = true;
          }

          setTransform(event.transform);
        }),
    [],
  );

  const applyTransform = useCallback(
    (next: ZoomTransform, duration = 0) => {
      const svg = svgRef.current;
      if (!svg) return;
      // Programmatic, so the zoom handler doesn't count it as interaction.
      if (duration) {
        select(svg)
          .transition()
          .duration(duration)
          .ease(easeCubicInOut)
          .call(zoomBehavior.transform, next);
      } else {
        select(svg).interrupt().call(zoomBehavior.transform, next);
      }
    },
    [zoomBehavior],
  );

  const updateScaleExtent = useCallback(
    (fitScale: number) => {
      zoomBehavior.scaleExtent([fitScale * MIN_ZOOM, fitScale * MAX_ZOOM]);
    },
    [zoomBehavior],
  );

  const fitTo = useCallback(
    (duration: number) => {
      const { width, height } = sizeRef.current;
      const { contentWidth, contentHeight } = contentRef.current;
      const { transform: fitted, scale } = getFitTransform(
        width,
        height,
        contentWidth,
        contentHeight,
      );

      hasInteractedRef.current = false;
      updateScaleExtent(scale);
      applyTransform(fitted, duration);
    },
    [applyTransform, updateScaleExtent],
  );

  const fit = useCallback(() => fitTo(0), [fitTo]);

  const zoomBy = useCallback(
    (factor: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      hasInteractedRef.current = true;
      select(svg).call(zoomBehavior.scaleBy, factor);
    },
    [zoomBehavior],
  );

  const zoomIn = useCallback(() => zoomBy(BUTTON_ZOOM_FACTOR), [zoomBy]);
  const zoomOut = useCallback(() => zoomBy(1 / BUTTON_ZOOM_FACTOR), [zoomBy]);

  /** Pans so that the graph point (x, y) is in the middle of the view. */
  const centreOn = useCallback(
    (x: number, y: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      hasInteractedRef.current = true;
      select(svg).call(zoomBehavior.translateTo, x, y);
    },
    [zoomBehavior],
  );

  // These run as layout effects so that the graph is measured and fitted
  // before the browser first paints it, rather than flashing unfitted.

  // Attach the zoom behaviour.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const selection = select(svg);
    selection.call(zoomBehavior);

    return () => {
      selection.on(".zoom", null);
    };
  }, [zoomBehavior]);

  // Track the svg's size.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    function updateSize(width: number, height: number) {
      setSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    }

    // Measure now: the observer's first report only comes after a paint.
    const { width, height } = svg.getBoundingClientRect();
    updateSize(width, height);

    const observer = new ResizeObserver(([entry]) => {
      updateSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(svg);

    return () => observer.disconnect();
  }, []);

  // Refit, or rescale the user's view, when the view or content size changes.
  useLayoutEffect(() => {
    const previousSize = sizeRef.current;
    sizeRef.current = size;

    let duration = 0;
    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey;
      hasInteractedRef.current = false;
      duration = resetDurationRef.current;
    }

    if (!size.width || !size.height) {
      return;
    }

    const { scale: fitScale } = getFitTransform(
      size.width,
      size.height,
      contentWidth,
      contentHeight,
    );

    if (!hasInteractedRef.current) {
      fitTo(duration);
      return;
    }

    updateScaleExtent(fitScale);

    // Keep the user's view in proportion when the container is resized.
    if (previousSize.width && previousSize.width !== size.width) {
      const ratio = size.width / previousSize.width;
      const { x, y, k } = transformRef.current;

      applyTransform(
        zoomIdentity.translate(x * ratio, y * ratio).scale(k * ratio),
      );
    }
  }, [
    size,
    contentWidth,
    contentHeight,
    resetKey,
    fitTo,
    applyTransform,
    updateScaleExtent,
  ]);

  return {
    svgRef,
    transform,
    size,
    fit,
    zoomIn,
    zoomOut,
    centreOn,
  };
}
