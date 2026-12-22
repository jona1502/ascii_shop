"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./admin-api";
import { ConfirmDialog } from "./admin-confirm-dialog";

/** Deletes a category without scenes, after a confirmation. */
export function CategoryDelete({
  slug,
  blocker,
}: {
  slug: string;
  /** Why the category cannot be deleted, or null. */
  blocker: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function remove() {
    setBusy(true);
    setFailure("");
    const result = await adminApi(
      "DELETE",
      `/api/admin/categories/${slug}`,
      {},
    );
    if (result.ok) {
      router.push("/admin/categories");
      router.refresh();
      return;
    }
    setBusy(false);
    setFailure(result.error);
  }

  return (
    <section className="max-w-2xl space-y-4" aria-labelledby="delete-title">
      <h2 id="delete-title" className="text-xl font-semibold">
        Delete
      </h2>
      <p className="text-ink-mute">
        Deleting is only possible for a category without scenes. Otherwise hide
        it.
      </p>
      <button
        type="button"
        className="btn-secondary"
        disabled={blocker !== null}
        onClick={() => {
          setFailure("");
          setOpen(true);
        }}
      >
        Delete category
      </button>
      {blocker && <p className="text-sm text-ink-mute">{blocker}</p>}
      <ConfirmDialog
        title="Delete category"
        open={open}
        busy={busy}
        error={failure}
        confirmLabel="Delete permanently"
        onClose={() => setOpen(false)}
        onConfirm={remove}
      >
        <p>
          Delete <span className="font-mono">{slug}</span> permanently? Its
          address will answer 404. This cannot be undone.
        </p>
      </ConfirmDialog>
    </section>
  );
}
