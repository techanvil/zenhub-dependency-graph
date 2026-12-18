declare global {
  interface Window {
    showSaveFilePicker: (options?: {
      suggestedName?: string;
      types?: Array<{
        description: string;
        accept: Record<string, string[]>;
      }>;
    }) => Promise<FileSystemFileHandle>;
  }
}

// Interactive UI that's left out of exports: dependency editing, info icons,
// and selection and drop outlines.
const NON_EXPORTED_SELECTOR = [
  ".zdg-dependency-handles",
  ".zdg-edit-overlay",
  ".zdg-edit-underlay",
  ".zdg-line-hits",
  ".zdg-info-icon",
  ".zdg-lassoo",
  ".zdg-drop-target",
].join(", ");

function getGraphElement({
  includeBackground,
}: {
  includeBackground: boolean;
}) {
  const graphElement = document.querySelector("svg#zdg-graph");
  const viewport = graphElement?.querySelector(
    ".zdg-viewport",
  ) as SVGGElement | null;
  if (!graphElement || !viewport) return { svgElement: null };

  // The graph's extent, in graph coordinates. Nodes may have been dragged
  // outside the original layout, so measure rather than use the layout size.
  // Leave out the UI that isn't exported, by hiding it while measuring.
  const nonExported = Array.from(
    viewport.querySelectorAll<SVGElement>(NON_EXPORTED_SELECTOR),
  );
  const previousDisplay = nonExported.map((el) => el.style.display);
  nonExported.forEach((el) => (el.style.display = "none"));
  const { x, y, width, height } = viewport.getBBox();
  nonExported.forEach((el, i) => (el.style.display = previousDisplay[i]));
  // Export at the current zoom level, so the PNG is as sharp as the view.
  const scale = viewport.transform.baseVal.consolidate()?.matrix.a ?? 1;

  const clonedGraphElement = graphElement.cloneNode(true) as SVGSVGElement;

  clonedGraphElement.removeAttribute("id");
  clonedGraphElement.removeAttribute("style");
  clonedGraphElement.removeAttribute("class");
  clonedGraphElement.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
  clonedGraphElement.setAttribute("width", `${width * scale}`);
  clonedGraphElement.setAttribute("height", `${height * scale}`);

  // The viewBox now does the panning and zooming.
  clonedGraphElement
    .querySelector(".zdg-viewport")
    ?.removeAttribute("transform");

  clonedGraphElement
    .querySelectorAll(NON_EXPORTED_SELECTOR)
    .forEach((el) => el.remove());

  // Resolve CSS custom properties so the exported SVG is self-contained.
  const computedStyle = getComputedStyle(document.documentElement);
  clonedGraphElement.querySelectorAll("*").forEach((el) => {
    const style = (el as HTMLElement).style;
    if (!style) return;
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      const value = style.getPropertyValue(prop);
      const match = value.match(/var\(--([^)]+)\)/);
      if (match) {
        const resolved = computedStyle.getPropertyValue(`--${match[1]}`).trim();
        if (resolved) {
          style.setProperty(prop, resolved);
        }
      }
    }
  });

  if (includeBackground) {
    const backgroundRect = clonedGraphElement.querySelector(
      ".zdg-background",
    ) as SVGRectElement;
    // Nodes may have been dragged outside the background, so cover everything.
    backgroundRect.setAttribute("x", x.toString());
    backgroundRect.setAttribute("y", y.toString());
    backgroundRect.setAttribute("width", width.toString());
    backgroundRect.setAttribute("height", height.toString());
    const bgColor =
      computedStyle.getPropertyValue("--zdg-node-bg").trim() || "white";
    backgroundRect.style.removeProperty("fill");
    backgroundRect.setAttribute("fill", bgColor);
  }

  return {
    svgElement: clonedGraphElement,
    width: width * scale,
    height: height * scale,
  };
}

export async function downloadSVG(
  epicName: string,
  { includeBackground }: { includeBackground: boolean },
) {
  const { svgElement } = getGraphElement({ includeBackground });
  if (!svgElement) return;

  // Serialize the SVG.
  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(svgElement);

  // Create a Blob from the SVG string.
  const blob = new Blob([svgString], { type: "image/svg+xml" });

  // Use the File System Access API to save the file.
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: `${epicName.replace(/[^a-zA-Z0-9]/g, "-")}-dependency-graph.svg`,
        types: [
          {
            description: "SVG File",
            accept: { "image/svg+xml": [".svg"] },
          },
        ],
      });

      // Write the file
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
    } catch (error) {
      console.error("Save file canceled or failed:", error);
    }
  } else {
    alert("Your browser does not support the File System Access API.");
  }
}

export async function copyPNG({
  includeBackground,
}: {
  includeBackground: boolean;
}) {
  const { svgElement, width, height } = getGraphElement({ includeBackground });
  if (!svgElement) return;

  // Convert the SVG to a PNG
  const pngBlob = await svgToPNG(svgElement, width, height);

  // Copy to the clipboard.
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ [pngBlob.type]: pngBlob }),
    ]);
  } catch (error) {
    console.error("Clipboard write failed:", error);
  }
}

async function svgToPNG(
  svgElement: SVGElement,
  width: number,
  height: number,
): Promise<Blob> {
  // Create a canvas and get its context
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;

  // Create an image element and set its source to the SVG.
  const img = new Image();
  const svgBlob = new Blob(
    [new XMLSerializer().serializeToString(svgElement)],
    { type: "image/svg+xml" },
  );
  const url = URL.createObjectURL(svgBlob);

  return new Promise((resolve) => {
    img.onload = () => {
      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(img, 0, 0);

      canvas.toBlob((blob) => {
        resolve(blob!);
      }, "image/png");
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
