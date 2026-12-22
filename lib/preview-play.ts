// No imports on purpose, so the tests can load this file directly.

/** What `navigator.connection` tells, where a browser has it. */
export type Connection = { saveData?: boolean; effectiveType?: string };

/** Data saver or a connection too slow for video: show the posters only. */
export function savesData(connection: Connection | undefined) {
  return Boolean(
    connection?.saveData ||
      ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? ""),
  );
}

// Coarse steps: an observer reports ratios only when they cross a threshold,
// and a fully visible element does not always report exactly 1.
const level = (ratio: number) =>
  ratio >= 0.98 ? 3 : ratio >= 0.75 ? 2 : ratio >= 0.5 ? 1 : 0;

export const visibilityThresholds = [0, 0.5, 0.75, 0.98];

/**
 * The one video that may play on a phone: the most visible preview, and of
 * equally visible ones the first in the page. `before` gives that order.
 */
export function createVideoSlot<Key>(before: (a: Key, b: Key) => boolean) {
  const offers = new Map<Key, number>();
  const listeners = new Set<() => void>();
  let current: Key | undefined;

  function pick() {
    let best: Key | undefined;
    let bestLevel = 0;
    for (const [key, ratio] of offers) {
      const next = level(ratio);
      if (!next || next < bestLevel) continue;
      if (next === bestLevel && best !== undefined && before(best, key))
        continue;
      best = key;
      bestLevel = next;
    }
    if (best === current) return;
    current = best;
    listeners.forEach((listener) => listener());
  }

  return {
    current: () => current,
    offer(key: Key, ratio: number) {
      offers.set(key, ratio);
      pick();
    },
    withdraw(key: Key) {
      if (offers.delete(key)) pick();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
