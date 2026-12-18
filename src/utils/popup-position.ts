/**
 * Calculates where to put a popup for the node at `anchor` (client
 * coordinates of the node's centre): to its right if there's room, otherwise
 * to its left, and always on screen.
 */
export function calculatePopupPosition(
  anchor: { x: number; y: number },
  {
    popupWidth = 0,
    popupHeight = 0,
    offset = 20,
  }: { popupWidth?: number; popupHeight?: number; offset?: number } = {},
): { x: number; y: number } {
  let left = anchor.x + offset;
  let top = anchor.y;

  // Adjust if popup would go off-screen horizontally
  if (left + popupWidth > window.innerWidth) {
    // Try positioning on the left side of the node (subtract offset to get node position, then subtract popup width)
    const nodePosition = left - offset;
    const leftSidePosition = nodePosition - popupWidth - offset;
    if (leftSidePosition >= 10) {
      const newLeft = leftSidePosition;
      left = newLeft;
    } else {
      // If left side doesn't work either, clamp to screen bounds
      left = window.innerWidth - popupWidth - 10;
    }
  }

  // Final safety check to ensure popup stays within screen bounds
  if (left < 10) {
    left = 10;
  }
  if (left + popupWidth > window.innerWidth - 10) {
    left = window.innerWidth - popupWidth - 10;
  }
  if (left < 0) {
    left = 0;
  }

  if (top < 10) {
    top = 10;
  }
  if (top + popupHeight > window.innerHeight) {
    top = window.innerHeight - popupHeight - 10;
  }
  if (top < 0) {
    top = 0;
  }

  return { x: left, y: top };
}
