"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./admin-api";
import { ConfirmDialog } from "./admin-confirm-dialog";

/** Deactivates a code after a confirmation, or activates it again. */
export function DiscountToggle({
  id,
  code,
  activate,
}: {
  id: string;
  code: string;
  /** True: the button switches the code on. */
  activate: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function change() {
    setBusy(true);
    setFailure("");
    const result = await adminApi("PATCH", `/api/admin/discounts/${id}`, {
      active: activate,
    });
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        aria-disabled={busy}
        onClick={() => {
          if (busy) return;
          setFailure("");
          if (activate) void change();
          else setOpen(true);
        }}
      >
        {activate ? "Activate" : "Deactivate"}
        <span className="sr-only"> {code}</span>
      </button>
      {activate && failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      {!activate && (
        <ConfirmDialog
          title="Deactivate code"
          open={open}
          busy={busy}
          error={failure}
          confirmLabel="Deactivate"
          onClose={() => setOpen(false)}
          onConfirm={change}
        >
          <p className="text-left whitespace-normal">
            Customers can no longer enter{" "}
            <span className="font-mono">{code}</span>. You can activate it
            again while it has not expired or been used up.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
