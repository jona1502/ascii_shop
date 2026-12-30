"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { AdminPanel } from "@/components/admin-panel";
import {
  maxPercent,
  maxQuantity,
  maxSteps,
  minQuantity,
} from "@/lib/discount-rules";
import {
  maxCustomOrderLimit,
  MESSAGE_MAX,
  type Settings,
} from "@/lib/settings-rules";

/** The inputs as typed; an empty field is not turned into a number. */
type Row = { key: number; quantity: string; percent: string };

const toRows = (steps: Settings["quantityDiscounts"]) =>
  steps.map(({ quantity, percent }, key) => ({
    key,
    quantity: String(quantity),
    percent: String(percent),
  }));

/** What Save would send of the editable fields, to tell whether it changed. */
const snapshot = (values: Settings, rows: Row[]) =>
  JSON.stringify([
    values,
    rows.map(({ quantity, percent }) => [quantity, percent]),
  ]);

function Toggle({
  title,
  checked,
  onChange,
  children,
}: {
  title: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 size-4 shrink-0 accent-action"
      />
      <span>
        <span className="form-label">{title}</span>
        <span className="text-ink-mute">{children}</span>
      </span>
    </label>
  );
}

export function SettingsForm({ initial }: { initial: Settings }) {
  const [values, setValues] = useState(initial);
  const [rows, setRows] = useState<Row[]>(() =>
    toRows(initial.quantityDiscounts),
  );
  const change = (key: number, field: "quantity" | "percent", text: string) =>
    setRows(
      rows.map((row) => (row.key === key ? { ...row, [field]: text } : row)),
    );
  const [saved, setSaved] = useState(() =>
    snapshot(initial, toRows(initial.quantityDiscounts)),
  );
  const dirty = snapshot(values, rows) !== saved;
  const set = (patch: Partial<Settings>) => setValues({ ...values, ...patch });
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
      setSaved(
        snapshot(data.settings, toRows(data.settings.quantityDiscounts)),
      );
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

  // A failed save stays readable; otherwise open changes come first.
  const failed = notice && !notice.ok;
  const status = failed || !dirty ? notice?.text : "Unsaved changes.";

  return (
    // The margin keeps a focused field clear of the bar at the bottom.
    <form
      onSubmit={save}
      className="space-y-4 [&_:is(a,button,input,textarea)]:scroll-mb-24"
    >
      <div className="grid items-start gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        <AdminPanel id="status-title" title="Shop status" className="space-y-5">
          <Toggle
            title="Maintenance mode"
            checked={values.maintenanceMode}
            onChange={(maintenanceMode) => set({ maintenanceMode })}
          >
            Shows the banner on every page and pauses checkout. Admin, sign-in
            and downloads keep working.
          </Toggle>
          <label className="form-label grid gap-2">
            Banner message
            <textarea
              className="field h-24 py-2"
              maxLength={MESSAGE_MAX}
              value={values.maintenanceMessage}
              onChange={(event) =>
                set({ maintenanceMessage: event.target.value })
              }
            />
            <span className="block text-sm font-normal text-ink-mute">
              {values.maintenanceMessage.length}/{MESSAGE_MAX}. Leave empty for
              the default text.
            </span>
          </label>
          <Toggle
            title="Checkout enabled"
            checked={values.checkoutEnabled}
            onChange={(checkoutEnabled) => set({ checkoutEnabled })}
          >
            Turn off to pause purchases without showing the banner.
          </Toggle>
        </AdminPanel>

        <AdminPanel
          id="orders-title"
          title="Orders and mail"
          className="space-y-5"
        >
          <Toggle
            title="Email me about new orders"
            checked={values.newOrderMail}
            onChange={(newOrderMail) => set({ newOrderMail })}
          >
            Sends the operator a short mail with the order number for every paid
            order.
          </Toggle>
          <Toggle
            title="Withdrawal function"
            checked={values.withdrawalFunction}
            onChange={(withdrawalFunction) => set({ withdrawalFunction })}
          >
            Adds the &quot;Withdraw from contract&quot; link to the footer and
            opens its form. Switch it on only after legal advice.
          </Toggle>
          <Toggle
            title="Count purchases per campaign"
            checked={values.campaignPurchases}
            onChange={(campaignPurchases) => set({ campaignPurchases })}
          >
            Passes the campaign name of a visit to the checkout and counts paid
            purchases per name and day of payment, without linking them to
            orders. Adds a paragraph to the privacy policy. Have the wording
            checked before you turn this on.
          </Toggle>
          <Toggle
            title="Custom orders"
            checked={values.customOrders}
            onChange={(customOrders) => set({ customOrders })}
          >
            Takes new orders for custom wallpapers. Turning it off keeps running
            chats open. Switch it on only after legal advice.
          </Toggle>
          <label className="form-label grid gap-2">
            Limit of open custom orders
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={maxCustomOrderLimit}
              step={1}
              className="field w-28"
              // An emptied field is not turned into a number.
              value={
                Number.isNaN(values.customOrderLimit)
                  ? ""
                  : values.customOrderLimit
              }
              onChange={(event) =>
                set({ customOrderLimit: event.target.valueAsNumber })
              }
            />
            <span className="block text-sm font-normal text-ink-mute">
              No new order while this many paid ones are not delivered.
            </span>
          </label>
        </AdminPanel>

        <AdminPanel id="discounts-title" title="Discounts" className="space-y-5">
          <fieldset className="grid gap-3 text-sm">
            <legend className="form-label">Quantity discount</legend>
            <p className="text-ink-mute">
              Applies to every scene of one checkout; day and night count as two
              scenes. No steps, no discount.
            </p>
            {rows.map((row, index) => (
              <div
                key={row.key}
                className="grid grid-cols-[minmax(0,7rem)_minmax(0,7rem)_auto] items-end gap-2"
              >
                {(
                  [
                    ["quantity", "From scenes", minQuantity, maxQuantity],
                    ["percent", "Percent off", 1, maxPercent],
                  ] as const
                ).map(([field, label, min, max]) => (
                  <label key={field} className="form-label grid gap-1">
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
                  className="btn-secondary justify-self-start px-3"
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
          <Toggle
            title="Discount codes"
            checked={values.promotionCodes}
            onChange={(promotionCodes) => set({ promotionCodes })}
          >
            Customers can enter a promotion code on the Stripe payment page. A
            code comes on top of the quantity discount. Create codes under{" "}
            <Link href="/admin/discounts" className="underline">
              Discounts
            </Link>
            .
          </Toggle>
        </AdminPanel>

        <AdminPanel id="system-title" title="System" className="@5xl:col-span-3">
          <ul className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <li>
              <Link
                href="/admin/settings/health"
                className="inline-block py-1 underline"
              >
                System health
              </Link>
              <span className="block text-ink-mute">
                Services, configuration and backups.
              </span>
            </li>
            <li>
              <Link
                href="/admin/settings/cleanup"
                className="inline-block py-1 underline"
              >
                Data cleanup
              </Link>
              <span className="block text-ink-mute">
                What the daily run would delete now.
              </span>
            </li>
          </ul>
        </AdminPanel>
      </div>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-canvas py-3">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
        <p
          role="status"
          className={`min-w-0 text-sm ${
            failed ? "text-danger" : dirty ? "text-ink-mute" : "text-success"
          }`}
        >
          {status}
        </p>
      </div>
    </form>
  );
}
