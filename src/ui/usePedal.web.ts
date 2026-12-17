import { useEffect, useRef } from "react";
import { pedalAction, type PedalAction } from "./pedalKeys";

export type { PedalAction } from "./pedalKeys";
export { pedalAction } from "./pedalKeys";

export function usePedal(onAction: (a: PedalAction) => void) {
  const cb = useRef(onAction);
  useEffect(() => {
    cb.current = onAction;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      const a = pedalAction(e.key === " " ? "Space" : e.key);
      if (!a) return;
      e.preventDefault();
      cb.current(a);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export const pedalSupported = true;
