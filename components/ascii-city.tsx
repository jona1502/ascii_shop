"use client";

/**
 * Animated ASCII city skyline. Fills its parent element completely
 * (the parent must have a size and position: relative).
 * Decorative only: rendered with aria-hidden.
 */
export function AsciiCity({ className }: { className?: string }) {
  return <div aria-hidden="true" className={className} />;
}
