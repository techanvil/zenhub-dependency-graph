import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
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

// Elements that handle their own dragging, so modifier-drags starting on
// them mustn't pan.
const NO_PAN_SELECTOR =
  ".zdg-dependency-handle, .zdg-dependency-edge-handle, .zdg-dependency-edge-delete, .zdg-line-hit, .zdg-info-icon";

// The user's view, kept while the graph is unmounted (e.g. while it reloads),
// so that it can be restored for the same epic.
let savedView: { key: unknown; transform: ZoomTransform } | null = null;

interface UseZoomOptions {
  contentWidth: number;
  contentHeight: number;
  /** Zoom state is kept while this stays the same, e.g. the epic. */
  resetKey: unknown;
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
}: UseZoomOptions) {
  const svgRef = useRef<T | null>(null);
  const [transform, setTransform] = useState<ZoomTransform>(zoomIdentity);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const hasInteractedRef = useRef(false);
  const resetKeyRef = useRef(resetKey);
  const sizeRef = useRef(size);
  const contentRef = useRef({ contentWidth, contentHeight });
  contentRef.current = { contentWidth, contentHeight };
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const zoomBehavior: ZoomBehavior<T, unknown> = useMemo(
    () =>
      d3Zoom<T, unknown>()
        .filter((event: any) => {
          if (event.type === "wheel" || event.type === "dblclick") {
            return true;
          }

          // Touch gestures pan and zoom as usual.
          if (event.type.startsWith("touch")) {
            return true;
          }

          if (
            event.button !== 0 ||
            !(event.altKey || event.shiftKey || event.ctrlKey)
          ) {
            // A plain drag lassoes, or drags a node.
            return false;
          }

          const target = event.target as Element;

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

          savedView = hasInteractedRef.current
            ? { key: resetKeyRef.current, transform: event.transform }
            : null;

          setTransform(event.transform);
        }),
    [],
  );

  const applyTransform = useCallback(
    (next: ZoomTransform) => {
      const svg = svgRef.current;
      if (!svg) return;
      // Programmatic, so the zoom handler doesn't count it as interaction.
      select(svg).call(zoomBehavior.transform, next);
    },
    [zoomBehavior],
  );

  const updateScaleExtent = useCallback(
    (fitScale: number) => {
      zoomBehavior.scaleExtent([fitScale * MIN_ZOOM, fitScale * MAX_ZOOM]);
    },
    [zoomBehavior],
  );

  const fit = useCallback(() => {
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
    applyTransform(fitted);
  }, [applyTransform, updateScaleExtent]);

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

    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey;
      hasInteractedRef.current = false;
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

    // Back on the graph the user was looking at, e.g. after a reload.
    const restorable = savedView;
    if (!previousSize.width && restorable && restorable.key === resetKey) {
      hasInteractedRef.current = true;
      updateScaleExtent(fitScale);
      applyTransform(restorable.transform);
      return;
    }

    if (!hasInteractedRef.current) {
      fit();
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
    // `fit` and friends are stable; only re-run for size and content changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, contentWidth, contentHeight, resetKey]);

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
