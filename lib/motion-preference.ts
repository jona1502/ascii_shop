// No imports on purpose, so the tests can load this file directly.

export const motionKey = "animations-paused";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Whether the visitor has paused the animations. Kept in the browser only.
 * `getStore` may throw (storage blocked): the choice then lasts as long as
 * the page.
 */
export function createMotionPreference(getStore: () => Store) {
  const listeners = new Set<() => void>();
  let fallback = false;
  const notify = () => listeners.forEach((listener) => listener());
  return {
    paused() {
      try {
        return getStore().getItem(motionKey) === "1";
      } catch {
        return fallback;
      }
    },
    set(paused: boolean) {
      fallback = paused;
      try {
        if (paused) getStore().setItem(motionKey, "1");
        else getStore().removeItem(motionKey);
      } catch {
        // The fallback above holds the choice.
      }
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** For changes made elsewhere, such as in another tab. */
    notify,
  };
}
