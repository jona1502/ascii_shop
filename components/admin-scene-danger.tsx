"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { adminApi } from "./admin-api";

/** Archive (always possible) and delete (only for scenes nobody ordered). */
export function SceneDanger({
  slug,
  archived,
  deleteBlocker,
}: {
  slug: string;
  archived: boolean;
  /** Why the scene cannot be deleted, or null. */
  deleteBlocker: string | null;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const opener = useRef<HTMLButtonElement>(null);

  function cancel() {
    setConfirming(false);
    opener.current?.focus();
  }

  async function archive() {
    setBusy(true);
    setFailure("");
    const result = await adminApi(
      "PATCH",
      `/api/admin/catalog/scenes/${slug}`,
      { status: "ARCHIVED" },
    );
    setBusy(false);
    if (result.ok) router.refresh();
    else setFailure(result.error);
  }

  async function remove() {
    setBusy(true);
    setFailure("");
    const result = await adminApi(
      "DELETE",
      `/api/admin/catalog/scenes/${slug}`,
      {},
    );
    setBusy(false);
    if (result.ok) router.push("/admin/catalog");
    else setFailure(result.error);
  }

  return (
    <section className="max-w-2xl space-y-4" aria-labelledby="danger-title">
      <h2 id="danger-title" className="text-xl font-semibold">
        Archive or delete
      </h2>
      <p className="text-ink-mute">
        Archiving hides the scene from the shop. Paid orders keep their
        downloads. Deleting removes the scene for good and is only possible
        if nobody ever ordered it and the scene is not live.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-secondary"
          disabled={busy || archived}
          onClick={archive}
        >
          {archived ? "Archived" : "Archive scene"}
        </button>
        <button
          ref={opener}
          type="button"
          className="btn-secondary"
          aria-expanded={confirming && !deleteBlocker}
          disabled={busy || deleteBlocker !== null}
          onClick={() => setConfirming(true)}
        >
          Delete scene
        </button>
      </div>
      {deleteBlocker && (
        <p className="text-sm text-ink-mute">{deleteBlocker}</p>
      )}
      {confirming && !deleteBlocker && (
        <div
          role="group"
          aria-label="Confirm deletion"
          className="space-y-3 rounded-md bg-surface p-4 text-sm"
          onKeyDown={(event) => event.key === "Escape" && cancel()}
        >
          <p>
            Delete <span className="font-mono">{slug}</span> permanently? Its
            files stay in storage. This cannot be undone.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              className="btn h-9 px-4 text-sm"
              disabled={busy}
              onClick={remove}
            >
              {busy ? "Deleting…" : "Delete permanently"}
            </button>
            <button
              type="button"
              className="btn-secondary h-9 px-4 text-sm"
              autoFocus
              onClick={cancel}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
    </section>
  );
}
