"use client";

import { useSyncExternalStore } from "react";
import { createMotionPreference, motionKey } from "@/lib/motion-preference";

export const motion = createMotionPreference(() => window.localStorage);

function subscribe(listener: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === motionKey || event.key === null) listener();
  };
  window.addEventListener("storage", sync);
  const leave = motion.subscribe(listener);
  return () => {
    window.removeEventListener("storage", sync);
    leave();
  };
}

export function useAnimationsPaused() {
  return useSyncExternalStore(subscribe, motion.paused, () => false);
}

/**
 * One switch for every moving picture of the shop. With reduced motion
 * nothing moves, so it is hidden (see .motion-toggle in shop.css).
 */
export function MotionToggle({ className = "" }: { className?: string }) {
  const paused = useAnimationsPaused();
  return (
    <button
      type="button"
      aria-pressed={paused}
      className={`motion-toggle ${className}`}
      onClick={() => motion.set(!paused)}
    >
      Pause animations
    </button>
  );
}
