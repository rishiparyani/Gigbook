// Bluetooth page turners and keyboards. They act as a keyboard: arrows, Page Up/Down, Space.
// Native: expo-key-event (needs a development or store build; in Expo Go the module is missing and
// this does nothing). Web: usePedal.web.ts.
import { requireOptionalNativeModule } from "expo";
import { useEffect, useRef } from "react";

import { pedalAction, type PedalAction } from "./pedalKeys";

export type { PedalAction } from "./pedalKeys";
export { pedalAction } from "./pedalKeys";

const available = !!requireOptionalNativeModule("ExpoKeyEvent");

export function usePedal(onAction: (a: PedalAction) => void) {
  const cb = useRef(onAction);
  useEffect(() => {
    cb.current = onAction;
  });
  useEffect(() => {
    if (!available) return;
    // Loaded only when the native module is there (it throws on import otherwise).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-key-event/build/ExpoKeyEventModule").default as {
      addListener: (e: "onKeyPress", l: (ev: { key: string; repeat?: boolean }) => void) => { remove(): void };
      startListening?: () => void;
      stopListening?: () => void;
    };
    mod.startListening?.();
    // Native key codes differ per platform; the library maps them to web names ("PageDown").
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { unifyKeyCode } = require("expo-key-event/build/utils/unifyKeyCode") as { unifyKeyCode: (k: string) => string };
    const sub = mod.addListener("onKeyPress", (ev) => {
      if (ev.repeat) return;
      const a = pedalAction(unifyKeyCode(ev.key));
      if (a) cb.current(a);
    });
    return () => {
      sub.remove();
      mod.stopListening?.();
    };
  }, []);
}

export const pedalSupported = available;
