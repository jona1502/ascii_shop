/** Reporting periods with Europe/Berlin day boundaries. No app imports. */

export type PeriodKey =
  | "today"
  | "7d"
  | "30d"
  | "month"
  | "lastmonth"
  | "year"
  | "custom";

export type Period = {
  key: PeriodKey;
  label: string;
  /** Inclusive start instant. */
  from: Date;
  /** Exclusive end instant. */
  to: Date;
  /** Inclusive first and last Berlin calendar day, as YYYY-MM-DD. */
  fromDay: string;
  toDay: string;
};

export const periodOptions: { key: Exclude<PeriodKey, "custom">; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "lastmonth", label: "Last month" },
  { key: "year", label: "This year" },
];

const ZONE = "Europe/Berlin";
const DEFAULT_KEY = "30d";
const MAX_CUSTOM_DAYS = 366 * 5;

export type Day = { y: number; m: number; d: number };

const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

function zoneParts(date: Date) {
  const out: Record<string, number> = {};
  for (const part of partsFormat.formatToParts(date)) {
    if (part.type !== "literal") out[part.type] = Number(part.value);
  }
  return out;
}

/** Offset of Berlin from UTC at the given instant, in milliseconds. */
function offsetMs(date: Date) {
  const p = zoneParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

function berlinDay(date: Date): Day {
  const p = zoneParts(date);
  return { y: p.year, m: p.month, d: p.day };
}

/** The instant at which the Berlin calendar day starts. */
export function startOfDay({ y, m, d }: Day) {
  const guess = Date.UTC(y, m - 1, d);
  let start = guess - offsetMs(new Date(guess));
  const corrected = guess - offsetMs(new Date(start));
  if (corrected !== start) start = corrected;
  return new Date(start);
}

export function addDays({ y, m, d }: Day, days: number): Day {
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
}

export function dayString({ y, m, d }: Day) {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseDay(value: unknown): Day | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const day = { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
  const check = new Date(Date.UTC(day.y, day.m - 1, day.d));
  const real =
    check.getUTCFullYear() === day.y &&
    check.getUTCMonth() === day.m - 1 &&
    check.getUTCDate() === day.d;
  return real && day.y >= 2000 && day.y <= 2100 ? day : null;
}

function build(key: PeriodKey, label: string, first: Day, last: Day): Period {
  return {
    key,
    label,
    from: startOfDay(first),
    to: startOfDay(addDays(last, 1)),
    fromDay: dayString(first),
    toDay: dayString(last),
  };
}

export function parsePeriod(
  params: { period?: unknown; from?: unknown; to?: unknown },
  now: Date = new Date(),
): Period {
  const today = berlinDay(now);

  const from = parseDay(params.from);
  const to = parseDay(params.to);
  if (from && to) {
    const days = (Date.UTC(to.y, to.m - 1, to.d) - Date.UTC(from.y, from.m - 1, from.d)) / 86_400_000;
    if (days >= 0 && days < MAX_CUSTOM_DAYS) {
      return build("custom", `${dayString(from)} to ${dayString(to)}`, from, to);
    }
    return parsePeriod({}, now);
  }

  const key = typeof params.period === "string" ? params.period : DEFAULT_KEY;
  switch (key) {
    case "today":
      return build("today", "Today", today, today);
    case "7d":
      return build("7d", "Last 7 days", addDays(today, -6), today);
    case "month": {
      const first = { y: today.y, m: today.m, d: 1 };
      const last = addDays({ y: today.y, m: today.m + 1, d: 1 }, -1);
      return build("month", "This month", first, normalize(last));
    }
    case "lastmonth": {
      const first = normalize({ y: today.y, m: today.m - 1, d: 1 });
      return build("lastmonth", "Last month", first, addDays({ y: today.y, m: today.m, d: 1 }, -1));
    }
    case "year":
      return build("year", "This year", { y: today.y, m: 1, d: 1 }, { y: today.y, m: 12, d: 31 });
    case "30d":
    default:
      return build("30d", "Last 30 days", addDays(today, -29), today);
  }
}

function normalize({ y, m, d }: Day): Day {
  return addDays({ y, m, d }, 0);
}
