import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { loadHealth } from "@/lib/health";
import type { CheckResult } from "@/lib/health-rules";
import { paymentMethodsLabel } from "@/lib/payment-methods";

export const metadata: Metadata = { title: "Admin · Health" };
export const dynamic = "force-dynamic";

const time = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

function stamp(date: Date | null) {
  return date ? `${time.format(date)} UTC` : "never";
}

function Row({
  label,
  status,
  children,
}: {
  label: string;
  status?: "ok" | "error" | "none";
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1 py-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-6">
      <dt className="font-medium">{label}</dt>
      <dd className="break-words">
        {status === "ok" && <span className="text-success">OK · </span>}
        {status === "error" && <span className="text-danger">Problem · </span>}
        {children}
      </dd>
    </div>
  );
}

function CheckRow({ label, result }: { label: string; result: CheckResult }) {
  return (
    <Row label={label} status={result.status}>
      {result.detail}
      {result.ms > 0 && (
        <span className="text-ink-mute"> ({result.ms} ms)</span>
      )}
    </Row>
  );
}

const backupState = {
  ok: "ok",
  pending: "none",
  off: "error",
  invalid: "error",
  failed: "error",
  stale: "error",
} as const;

const cleanupState = {
  ok: "ok",
  pending: "none",
  invalid: "error",
  failed: "error",
  stale: "error",
} as const;

export default async function AdminHealthPage() {
  await requireAdmin();
  const health = await loadHealth();
  const { webhook, payments, refused } = health;
  return (
    <main className="space-y-8">
      <div className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>System health</h1>
        <p>
          <Link href="/admin/settings" className="inline-block py-1">Back to settings</Link>
        </p>
      </div>
      <dl className="max-w-3xl divide-y divide-line border-y border-line">
        <CheckRow label="Database" result={health.database} />
        <Row label="Payments" status={payments.status}>
          {payments.detail}
        </Row>
        <Row label={paymentMethodsLabel} status={health.methods.status}>
          {health.methods.detail}
        </Row>
        <CheckRow label="Stripe" result={health.stripe} />
        <CheckRow label="Storage (R2)" result={health.r2} />
        <CheckRow label="Email (Resend)" result={health.resend} />
        <Row
          label="Settings"
          status={health.settingsFallback ? "error" : "ok"}
        >
          {health.settingsFallback
            ? "Last load used the defaults (database read failed)"
            : "Last load read from the database"}
        </Row>
        <Row label="Seller details" status={health.seller.status}>
          {health.seller.detail}
        </Row>
        <Row label="Tax mode" status={health.tax.status}>
          {health.tax.detail}
        </Row>
        <Row label="Legal texts in mail" status={health.legalMail.status}>
          {health.legalMail.detail}
        </Row>
        <Row label="Last webhook" status={webhook.error ? "error" : "none"}>
          {webhook.error ? (
            "Could not read events"
          ) : webhook.receivedAt ? (
            <>
              {webhook.type} received {stamp(webhook.receivedAt)}, processed{" "}
              {stamp(webhook.processedAt)}
            </>
          ) : (
            "No events received yet"
          )}
        </Row>
        {refused && (
          <Row label="Refused webhook" status="error">
            {refused.livemode ? "Live" : "Test"} event {refused.type}, received{" "}
            {stamp(refused.receivedAt)}, was not applied.{" "}
            {refused.livemode
              ? "Stripe sends it again for up to three days. Check the payment mode above."
              : "Check the payment mode above and that STRIPE_WEBHOOK_SECRET belongs to the endpoint of that mode."}
          </Row>
        )}
        <Row label="Last backup" status={backupState[health.backup.level]}>
          {health.backup.detail}
        </Row>
        <Row label="Data cleanup" status={cleanupState[health.cleanup.level]}>
          {health.cleanup.detail}{" "}
          <Link href="/admin/settings/cleanup">Preview</Link>
        </Row>
        <Row label="App">
          Version {health.app.version} · commit {health.app.commit}
        </Row>
      </dl>
    </main>
  );
}
