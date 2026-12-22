// No imports on purpose, so the tests can load this file directly.

/**
 * Where an arrow key, Home or End moves the focus in a menu of `count`
 * entries. `current` is -1 while the focus is on the menu button. Null for
 * keys the menu leaves alone.
 */
export function nextMenuIndex(key: string, current: number, count: number) {
  if (!count) return null;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowUp") return current > 0 ? current - 1 : count - 1;
  return null;
}
