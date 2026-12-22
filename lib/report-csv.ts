/** CSV building for the admin exports. Only type imports from the app. */
import type { OssRow, ReportOrder } from "./report";

/** A pre-formatted value that is written as is, e.g. a signed amount. */
export type Raw = { raw: string };
export type Cell = string | number | null | Raw;

const BOM = "\uFEFF";
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  if (typeof value === "object") return value.raw;
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Cents as an amount with a dot and two places; null stays empty. */
export function eur(cents: number | null): Raw | null {
  if (cents === null) return null;
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return { raw: `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}` };
}

/** UTF-8 with BOM (for Excel) and CRLF line endings. */
export function toCsv(header: string[], rows: Cell[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `${BOM}${lines.join("\r\n")}\r\n`;
}

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function berlinDate(date: Date) {
  return dayFormat.format(date);
}

const counted = (orders: ReportOrder[]) => orders.filter((o) => o.status !== "PENDING");

export function ordersCsv(orders: ReportOrder[]): string {
  return toCsv(
    [
      "date", "order_id", "payment_intent", "email", "country",
      "net", "tax", "gross", "refunded", "currency", "status",
      // Added later, at the end so that existing columns keep their place.
      "discount", "discount_code",
    ],
    counted(orders).map((o) => [
      berlinDate(o.createdAt),
      o.id,
      o.paymentIntentId,
      o.email,
      o.country,
      o.tax === null ? null : eur(o.total - o.tax),
      eur(o.tax),
      eur(o.total),
      eur(o.refundedAmount),
      o.currency.toUpperCase(),
      o.status,
      eur(o.discount ?? 0),
      o.discountCode ?? null,
    ]),
  );
}

export function ossCsv(rows: OssRow[]): string {
  return toCsv(
    [
      "country", "tax_rate_percent", "net", "tax", "gross", "refunded",
      "tax_refunded", "net_after_refunds", "orders",
    ],
    rows.map((r) => [
      r.country ?? "unknown",
      r.rate ?? "unknown",
      eur(r.net),
      eur(r.tax),
      eur(r.gross),
      eur(r.refunded),
      eur(r.taxRefunded),
      eur(r.netAfterRefunds),
      r.count,
    ]),
  );
}

export function itemsCsv(orders: ReportOrder[]): string {
  return toCsv(
    [
      "date", "order_id", "scene", "package", "name", "price", "currency",
      "status", "list_price",
    ],
    counted(orders).flatMap((o) =>
      o.items.map((item) => [
        berlinDate(o.createdAt),
        o.id,
        item.scene,
        item.package,
        item.name,
        eur(item.price),
        o.currency.toUpperCase(),
        o.status,
        eur(item.listPrice ?? item.price),
      ]),
    ),
  );
}
