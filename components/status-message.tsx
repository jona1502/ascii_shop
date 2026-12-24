"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * Feedback next to the button or form that caused it. It stays until the next
 * action. Always rendered, so that screen readers know the region before
 * something appears in it; without a message it takes no room.
 */
export function StatusMessage({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) {
  // A message that is there from the start is filled in a moment later, else
  // it would not be read out.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 100);
    return () => clearTimeout(timer);
  }, []);
  const shown = ready && Boolean(children);
  return (
    <div
      role="status"
      className={shown ? `text-sm break-words ${className}` : "sr-only"}
    >
      {shown && children}
    </div>
  );
}
