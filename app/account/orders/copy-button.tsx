"use client";

import { useState } from "react";

export function CopyButton({ value }: { value: string }) {
  const [status, setStatus] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setStatus("Copied.");
          } catch {
            setStatus("Please select and copy the number.");
          }
        }}
      >
        Copy order number
      </button>
      <span role="status" className="text-sm text-ink-mute">
        {status}
      </span>
    </>
  );
}
