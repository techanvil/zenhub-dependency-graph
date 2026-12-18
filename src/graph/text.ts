/**
 * Text fitting for SVG node labels, without needing the text in the DOM.
 */

export type MeasureText = (text: string) => number;

export interface FontSpec {
  size: number;
  weight?: "normal" | "bold";
  family?: string;
}

// Measure at a large size and scale down. Measuring at the tiny sizes we
// draw at (4-8 units) lets font hinting skew the widths.
const MEASURE_SIZE = 100;

let canvasContext: CanvasRenderingContext2D | null | undefined;
const widthCache = new Map<string, number>();

function getCanvasContext() {
  if (canvasContext === undefined) {
    canvasContext =
      typeof document === "undefined"
        ? null
        : document.createElement("canvas").getContext("2d");
  }

  return canvasContext;
}

/** Returns a function measuring text width in SVG user units for this font. */
export function createMeasurer({
  size,
  weight = "normal",
  family = "sans-serif",
}: FontSpec): MeasureText {
  const font = `${weight} ${MEASURE_SIZE}px ${family}`;
  const scale = size / MEASURE_SIZE;

  return (text: string) => {
    const key = `${font}|${text}`;
    let width = widthCache.get(key);

    if (width === undefined) {
      const context = getCanvasContext();

      if (!context) {
        // No canvas (e.g. in tests): a rough estimate.
        width = text.length * MEASURE_SIZE * 0.5;
      } else {
        context.font = font;
        width = context.measureText(text).width;
      }

      widthCache.set(key, width);
    }

    return width * scale;
  };
}

/**
 * Shortens `text` with an ellipsis until it fits `maxWidth`. Text that already
 * fits is returned as it is.
 */
export function truncate(
  text: string,
  maxWidth: number,
  measure: MeasureText,
): string {
  if (measure(text) <= maxWidth) {
    return text;
  }

  let shortened = text;
  let result = text;

  while (shortened.length > 0) {
    shortened = shortened.slice(0, -1);
    result = shortened + "\u2026";

    if (measure(result) <= maxWidth) {
      break;
    }
  }

  return result;
}

/**
 * Splits `text` into at most `maxLines` lines that fit `maxWidth`, with the
 * last line truncated if the text doesn't fit.
 *
 * This follows the greedy algorithm the d3 renderer used, so that labels
 * wrap the same way they always have.
 */
export function wrapLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  measure: MeasureText,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [""];
  let line: string[] = [];

  for (const word of words) {
    const last = lines.length - 1;

    line.push(word);
    lines[last] = line.join(" ");

    if (measure(lines[last]) <= maxWidth) {
      continue;
    }

    if (lines.length === maxLines) {
      // Out of lines: keep collecting words on this one, truncated.
      lines[last] = truncate(lines[last], maxWidth, measure);
    } else {
      line.pop();
      lines[last] = line.join(" ");
      line = [word];
      lines.push(word);
    }
  }

  return lines;
}
