"use client";

import { useState, type FormEvent } from "react";
import { MESSAGE_MAX, type Settings } from "@/lib/settings-rules";

export function SettingsForm({ initial }: { initial: Settings }) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(undefined);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? "Could not save.");
      setValues(data.settings);
      setNotice({ ok: true, text: "Settings saved." });
    } catch (failure) {
      setNotice({
        ok: false,
        text: failure instanceof Error ? failure.message : "Could not save.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="grid max-w-xl gap-6">
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={values.maintenanceMode}
          onChange={(event) =>
            setValues({ ...values, maintenanceMode: event.target.checked })
          }
          className="mt-1 size-4 shrink-0 accent-action"
        />
        <span>
          <span className="form-label">Maintenance mode</span>
          <span className="text-ink-mute">
            Shows the banner on every page and pauses checkout. Admin, sign-in
            and downloads keep working.
          </span>
        </span>
      </label>
      <label className="form-label space-y-2">
        Banner message
        <textarea
          className="field h-24 py-2"
          maxLength={MESSAGE_MAX}
          value={values.maintenanceMessage}
          onChange={(event) =>
            setValues({ ...values, maintenanceMessage: event.target.value })
          }
        />
        <span className="block text-sm font-normal text-ink-mute">
          {values.maintenanceMessage.length}/{MESSAGE_MAX}. Leave empty for the
          default text.
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={values.checkoutEnabled}
          onChange={(event) =>
            setValues({ ...values, checkoutEnabled: event.target.checked })
          }
          className="mt-1 size-4 shrink-0 accent-action"
        />
        <span>
          <span className="form-label">Checkout enabled</span>
          <span className="text-ink-mute">
            Turn off to pause purchases without showing the banner.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={values.newOrderMail}
          onChange={(event) =>
            setValues({ ...values, newOrderMail: event.target.checked })
          }
          className="mt-1 size-4 shrink-0 accent-action"
        />
        <span>
          <span className="form-label">Email me about new orders</span>
          <span className="text-ink-mute">
            Sends the operator a short mail with the order number for every paid
            order.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={values.campaignPurchases}
          onChange={(event) =>
            setValues({ ...values, campaignPurchases: event.target.checked })
          }
          className="mt-1 size-4 shrink-0 accent-action"
        />
        <span>
          <span className="form-label">Count purchases per campaign</span>
          <span className="text-ink-mute">
            Passes the campaign name of a visit to the checkout and counts paid
            purchases per name and day of payment, without linking them to
            orders. Adds a paragraph to the privacy policy. Have the wording checked before you
            turn this on.
          </span>
        </span>
      </label>
      <div className="flex items-center gap-4">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
        <p
          role="status"
          className={`text-sm ${notice?.ok ? "text-success" : "text-danger"}`}
        >
          {notice?.text}
        </p>
      </div>
    </form>
  );
}
