"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type KeyboardEvent } from "react";
import { tooSmallMessage } from "@/lib/discount-code-rules";

export type AppliedCode = {
  code: string;
  state: "ok" | "sign_in" | "not_first" | "invalid" | "unavailable";
};

const messages: Record<Exclude<AppliedCode["state"], "ok" | "sign_in">, string> =
  {
    not_first: "This code is for first orders only, and you have ordered before.",
    invalid: "This code is unknown or no longer valid.",
    unavailable: "The code cannot be checked right now. Try again later.",
  };

/**
 * The field for first-order codes. It sits inside the checkout form, so it is
 * no form of its own.
 */
export function CartCodeField({
  applied,
  tooSmall,
}: {
  applied: AppliedCode | null;
  tooSmall: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function send(method: "POST" | "DELETE") {
    if (busy || (method === "POST" && !value.trim())) return;
    setBusy(true);
    setFailure("");
    try {
      const response = await fetch("/api/cart/code", {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: value }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? "The request failed.");
      setValue("");
      router.refresh();
    } catch (error) {
      setFailure(
        error instanceof Error ? error.message : "The request failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  // Enter applies the code instead of starting the checkout.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void send("POST");
  }

  return (
    <div className="grid gap-2 border-t border-line pt-4 text-sm">
      {applied ? (
        <>
          <div className="flex items-start justify-between gap-4">
            <p className="min-w-0 break-words">
              Code <span className="font-mono font-semibold">{applied.code}</span>
              {applied.state === "ok" && " applied"}
            </p>
            <button
              type="button"
              aria-disabled={busy || undefined}
              onClick={() => send("DELETE")}
              className="min-h-6 underline underline-offset-4"
            >
              Remove code
            </button>
          </div>
          <div role="status">
            {applied.state === "sign_in" ? (
              <p>
                <Link
                  href="/sign-in?next=/cart"
                  className="underline underline-offset-4"
                >
                  Sign in
                </Link>{" "}
                with a confirmed email address to use this code. Without it you
                pay the total shown.
              </p>
            ) : applied.state === "ok" ? (
              tooSmall && <p className="text-danger">{tooSmallMessage}</p>
            ) : (
              <p className="text-danger">{messages[applied.state]}</p>
            )}
          </div>
        </>
      ) : (
        <>
          <label htmlFor="cart-code" className="form-label">
            First-order code
          </label>
          <div className="flex gap-2">
            <input
              id="cart-code"
              className="field min-w-0 flex-1 bg-canvas uppercase"
              value={value}
              maxLength={30}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="cart-code-hint"
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <button
              type="button"
              className="btn-secondary"
              aria-disabled={busy || undefined}
              onClick={() => send("POST")}
            >
              Apply
            </button>
          </div>
          <p id="cart-code-hint" className="text-ink-mute">
            Only first-order codes go here. For others, you can enter a discount
            code on the payment page.
          </p>
        </>
      )}
      {failure && (
        <p role="alert" className="text-danger">
          {failure}
        </p>
      )}
    </div>
  );
}
