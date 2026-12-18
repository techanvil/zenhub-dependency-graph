import { useEffect, useState } from "react";

/**
 * Whether the Control key is held. Mouse events report modifiers too, but
 * this also catches presses while the pointer is still.
 */
export function useCtrlKey() {
  const [ctrlDown, setCtrlDown] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Control") setCtrlDown(true);
    }

    function onKeyUp(e: KeyboardEvent) {
      if (e.key === "Control") setCtrlDown(false);
    }

    function onBlur() {
      setCtrlDown(false);
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  return ctrlDown;
}
