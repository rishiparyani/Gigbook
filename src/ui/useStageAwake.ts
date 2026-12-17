import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect, useId } from "react";

/** Keeps the screen on while a song or gig is open. Failures (a browser saying no) are ignored. */
export function useStageAwake() {
  const tag = "gigbook-" + useId();
  useEffect(() => {
    let on = false;
    activateKeepAwakeAsync(tag)
      .then(() => (on = true))
      .catch(() => undefined);
    return () => {
      if (on) void Promise.resolve(deactivateKeepAwake(tag)).catch(() => undefined);
    };
  }, [tag]);
}
