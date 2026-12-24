"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MESSAGE_MAX } from "@/lib/settings-rules";
import { adminApi } from "./admin-api";

export function PromoBannerForm({
  initial,
  codes,
}: {
  initial: { promoBanner: boolean; promoText: string; promoCode: string };
  /** Codes to choose from: the active ones and the one already chosen. */
  codes: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>();

  function set<K extends keyof typeof initial>(
    key: K,
    value: (typeof initial)[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setNotice(undefined);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(undefined);
    const result = await adminApi(
      "PATCH",
      "/api/admin/discounts/banner",
      values,
    );
    setBusy(false);
    setNotice(
      result.ok
        ? { ok: true, text: "Banner saved." }
        : { ok: false, text: result.error },
    );
    if (result.ok) router.refresh();
  }

  return (
    <form className="max-w-2xl space-y-4" onSubmit={submit}>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          className="size-4 accent-action"
          checked={values.promoBanner}
          onChange={(event) => set("promoBanner", event.target.checked)}
        />
        Show the banner
      </label>
      <label className="form-label block space-y-1">
        Banner text
        <textarea
          className="field h-24 py-2 font-normal"
          maxLength={MESSAGE_MAX}
          value={values.promoText}
          placeholder="50% off with WELCOME50"
          onChange={(event) => set("promoText", event.target.value)}
        />
        <span className="block font-normal text-ink-mute">
          {values.promoText.length}/{MESSAGE_MAX}. Plain text; name the code in
          it.
        </span>
      </label>
      <label className="form-label block space-y-1">
        Code of the banner
        <select
          className="field font-normal"
          value={values.promoCode}
          onChange={(event) => set("promoCode", event.target.value)}
        >
          <option value="">No code</option>
          {codes.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? "Saving…" : "Save banner"}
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
