// Pure rules for the admin audit log: list filter, links, and how an entry is
// put into words. No `@/` imports, so the tests load this file directly.
import type { Prisma } from "@prisma/client";
import { priceText } from "../components/price-text.ts";
import { parseSteps, stepText } from "./discount-rules.ts";
import { parsePage } from "./customer-rules.ts";
import { addDays, dayString, parseDay, startOfDay } from "./report-period.ts";

export type AuditFilter = {
  /** First and last Berlin day, inclusive, as YYYY-MM-DD. Null is open. */
  from: string | null;
  to: string | null;
  action: string | null;
  /** `targetType` of the entries. */
  target: string | null;
  /** `targetId` of the entries. */
  id: string | null;
};

type Param = string | string[] | undefined;
export type AuditParams = Partial<Record<keyof AuditFilter | "page", Param>>;

const actionPattern = /^[A-Za-z0-9_.:-]{1,64}$/;
const typePattern = /^[A-Za-z0-9_-]{1,32}$/;
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;

const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

function matching(value: Param, pattern: RegExp) {
  const text = first(value)?.trim() ?? "";
  return pattern.test(text) ? text : null;
}

function parseDate(value: Param) {
  const day = parseDay(first(value));
  return day ? dayString(day) : null;
}

/** Reads the list state from the URL. Invalid values are ignored. */
export function parseAuditFilter(params: AuditParams) {
  let from = parseDate(params.from);
  let to = parseDate(params.to);
  if (from && to && from > to) from = to = null;
  const filter: AuditFilter = {
    from,
    to,
    action: matching(params.action, actionPattern),
    target: matching(params.target, typePattern),
    id: matching(params.id, idPattern),
  };
  return { filter, page: parsePage(params.page) };
}

export function isAuditFiltered(filter: AuditFilter) {
  return Object.values(filter).some(Boolean);
}

export function buildAuditWhere(
  filter: AuditFilter,
): Prisma.AuditLogWhereInput {
  const { from, to, action, target, id } = filter;
  const parts: Prisma.AuditLogWhereInput[] = [];
  if (action) parts.push({ action });
  if (target) parts.push({ targetType: target });
  if (id) parts.push({ targetId: id });
  const fromDay = parseDay(from);
  const toDay = parseDay(to);
  if (fromDay || toDay)
    parts.push({
      createdAt: {
        ...(fromDay && { gte: startOfDay(fromDay) }),
        ...(toDay && { lt: startOfDay(addDays(toDay, 1)) }),
      },
    });
  return parts.length ? { AND: parts } : {};
}

export function auditHref(filter: AuditFilter, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter))
    if (value) params.set(key, value);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/admin/audit?${text}` : "/admin/audit";
}

/** All entries about one customer, order or scene. */
export function targetHistoryHref(target: string, id: string) {
  return auditHref({ from: null, to: null, action: null, target, id }, 1);
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const spaced = (text: string) => text.replace(/[_-]+/g, " ").trim();

/** "order.revoke_links" becomes "Order · revoke links", for any action. */
export function actionLabel(action: string) {
  const text = action.split(".").map(spaced).filter(Boolean).join(" · ");
  return text ? capitalize(text) : "Unknown action";
}

const targetLabels = new Map([
  ["user", "Account"],
  ["order", "Order"],
  ["Product", "Scene"],
  ["Category", "Category"],
  ["discount", "Discount code"],
  ["Setting", "Settings"],
  ["export", "Export"],
  ["withdrawal", "Withdrawal"],
  ["customOrder", "Custom order"],
]);

export function targetLabel(type: string) {
  return targetLabels.get(type) ?? capitalize(spaced(type));
}

/** Target types whose page depends on a record that may be gone by now. */
export const recordPaths = new Map([
  ["user", "/admin/customers/"],
  ["order", "/admin/orders/"],
  ["Product", "/admin/catalog/"],
  ["Category", "/admin/categories/"],
  ["customOrder", "/admin/custom/"],
]);

/** The admin page of a target, or null if there is none. */
export function targetPath(type: string | null, id: string | null) {
  if (type === "Setting") return "/admin/settings";
  if (type === "export") return "/admin/exports";
  if (type === "discount") return "/admin/discounts";
  if (type === "withdrawal") return "/admin/withdrawals?status=all";
  const base = recordPaths.get(type ?? "");
  return base && id && idPattern.test(id) ? `${base}${id}` : null;
}

export type Change =
  | { field: string; kind: "changed" | "same"; before: string; after: string }
  | { field: string; kind: "added"; before: null; after: string }
  | { field: string; kind: "removed"; before: string; after: null };

const maxDepth = 3;
const maxFields = 50;
const maxKey = 60;
/** Fields that the writers of these actions fill with cents. */
const centFields = new Set(["price", "amount", "refundedAmount"]);
const centActions = /^(order|catalog)\./;

const short = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

/** Longer values are folded. */
export const previewLength = 200;
const contextLength = 40;

/**
 * The part of a value shown while it is folded. With the value of the other
 * side, it starts shortly before the first difference, so a change late in a
 * long text is visible.
 */
export function preview(text: string, other?: string) {
  if (text.length <= previewLength) return text;
  let start = 0;
  if (other !== undefined) {
    let differs = 0;
    while (differs < text.length && text[differs] === other[differs]) differs++;
    start = Math.max(0, differs - contextLength);
  }
  const end = start + previewLength;
  return `${start ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Words for camelCase names; anything else is data, such as a scene slug. */
function fieldName(key: string, index: number) {
  const words = /^[a-z][A-Za-z0-9]*$/.test(key)
    ? key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
    : null;
  const name = words === null ? key : index ? words : capitalize(words);
  return short(name, maxKey);
}

function json(value: unknown) {
  try {
    return JSON.stringify(value) ?? "none";
  } catch {
    return "too deeply nested to show";
  }
}

const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const berlinTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

/** Stored timestamps are UTC; show them like every other date of the admin. */
function stringText(value: string) {
  if (!isoTime.test(value)) return value || "empty";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : berlinTime.format(date);
}

function valueText(value: unknown): string {
  if (value === null) return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return stringText(value);
  if (Array.isArray(value)) {
    if (!value.length) return "empty";
    const steps = parseSteps(value);
    if (steps) return steps.map(stepText).join(", ");
    return value.every((item) => item === null || typeof item !== "object")
      ? value.map(valueText).join(", ")
      : json(value);
  }
  if (isRecord(value)) return Object.keys(value).length ? json(value) : "empty";
  return String(value);
}

/** The fields of one side of an entry, keyed by their path. */
function fields(action: string, value: unknown) {
  const out = new Map<string, { field: string; text: string }>();
  const add = (path: string[], item: unknown) => {
    const last = path.at(-1) ?? "";
    const cents =
      centActions.test(action) &&
      centFields.has(last) &&
      Number.isInteger(item);
    out.set(JSON.stringify(path), {
      field: path.length ? path.map(fieldName).join(" › ") : "Value",
      text: cents ? priceText(item as number) : valueText(item),
    });
  };
  const walk = (path: string[], item: unknown) => {
    const entries = isRecord(item) ? Object.entries(item) : [];
    if (entries.length && path.length < maxDepth)
      for (const [key, child] of entries) walk([...path, key], child);
    else add(path, item);
  };
  if (isRecord(value))
    for (const [key, child] of Object.entries(value)) walk([key], child);
  else if (value !== null && value !== undefined) add([], value);
  return out;
}

/**
 * What an entry changed, field by field. Accepts any JSON. A value recorded on
 * one side only is not a change to or from nothing, so it is told apart.
 * Unchanged values are left out unless there is nothing else to show.
 */
export function describeChanges(
  action: string,
  before: unknown,
  after: unknown,
) {
  const old = fields(action, before);
  const next = fields(action, after);
  const all: Change[] = [];
  for (const key of new Set([...old.keys(), ...next.keys()])) {
    const was = old.get(key);
    const is = next.get(key);
    const field = (is ?? was)!.field;
    if (was && is)
      all.push({
        field,
        kind: was.text === is.text ? "same" : "changed",
        before: was.text,
        after: is.text,
      });
    else if (is)
      all.push({
        field,
        kind: "added",
        before: null,
        after: is.text,
      });
    else
      all.push({
        field,
        kind: "removed",
        before: was!.text,
        after: null,
      });
  }
  const differing = all.filter((change) => change.kind !== "same");
  const rows = differing.length ? differing : all;
  return {
    rows: rows.slice(0, maxFields),
    more: Math.max(0, rows.length - maxFields),
  };
}
