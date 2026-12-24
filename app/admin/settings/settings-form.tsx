"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  maxPercent,
  maxQuantity,
  maxSteps,
  minQuantity,
} from "@/lib/discount-rules";
import { MESSAGE_MAX, type Settings } from "@/lib/settings-rules";

/** The inputs as typed; an empty field is not turned into a number. */
type Row = { key: number; quantity: string; percent: string };

const toRows = (steps: Settings["quantityDiscounts"]) =>
  steps.map(({ quantity, percent }, key) => ({
    key,
    quantity: String(quantity),
    percent: String(percent),
  }));

export function SettingsForm({ initial }: { initial: Settings }) {
  const [values, setValues] = useState(initial);
  const [rows, setRows] = useState<Row[]>(() =>
    toRows(initial.quantityDiscounts),
  );
  const change = (key: number, field: "quantity" | "percent", text: string) =>
    setRows(
      rows.map((row) => (row.key === key ? { ...row, [field]: text } : row)),
    );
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
        body: JSON.stringify({
          ...values,
          // The banner is edited under Discounts; an older tab must not undo it.
          promoBanner: undefined,
          promoText: undefined,
          promoCode: undefined,
          quantityDiscounts: rows.map(({ quantity, percent }) => ({
            quantity: Number(quantity),
            percent: Number(percent),
          })),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? "Could not save.");
      setValues(data.settings);
      setRows(toRows(data.settings.quantityDiscounts));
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
          checked={values.withdrawalFunction}
          onChange={(event) =>
            setValues({ ...values, withdrawalFunction: event.target.checked })
          }
          className="mt-1 size-4 shrink-0 accent-action"
        />
        <span>
          <span className="form-label">Withdrawal function</span>
          <span className="text-ink-mute">
            Adds the &quot;Withdraw from contract&quot; link to the footer and
            opens its form. Switch it on only after legal advice.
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
      <fieldset className="grid gap-3 border-t border-line pt-6 text-sm">
        <legend className="form-label">Quantity discount</legend>
        <p className="text-ink-mute">
          Applies to every scene of one checkout; day and night count as two
          scenes. No steps, no discount.
        </p>
        {rows.map((row, index) => (
          <div key={row.key} className="flex flex-wrap items-end gap-3">
            {(
              [
                ["quantity", "From scenes", minQuantity, maxQuantity],
                ["percent", "Percent off", 1, maxPercent],
              ] as const
            ).map(([field, label, min, max]) => (
              <label key={field} className="form-label grid w-28 gap-1">
                {label}
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={min}
                  max={max}
                  step={1}
                  className="field"
                  value={row[field]}
                  onChange={(event) =>
                    change(row.key, field, event.target.value)
                  }
                />
              </label>
            ))}
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                setRows(rows.filter((entry) => entry.key !== row.key))
              }
            >
              Remove<span className="sr-only"> step {index + 1}</span>
            </button>
          </div>
        ))}
        {rows.length < maxSteps && (
          <button
            type="button"
            className="btn-secondary w-fit"
            onClick={() =>
              setRows([
                ...rows,
                {
                  key: Math.max(-1, ...rows.map((row) => row.key)) + 1,
                  quantity: "",
                  percent: "",
                },
              ])
            }
          >
            Add step
          </button>
        )}
      </fieldset>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={values.promotionCodes}
          onChange={(event) =>
            setValues({ ...values, promotionCodes: event.target.checked })
          }
          className="mt-1 size-4 shrink-0 accent-action"
        />
        <span>
          <span className="form-label">Discount codes</span>
          <span className="text-ink-mute">
            Customers can enter a promotion code on the Stripe payment page.
            A code comes on top of the quantity discount. Create codes under{" "}
            <Link href="/admin/discounts" className="underline">
              Discounts
            </Link>
            .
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
