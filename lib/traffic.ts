/** Pure helpers for the admin traffic page. No app imports. */
import { campaigns, type Campaign } from "./campaign-rules.ts";

export type DayRow = {
  /** Berlin calendar day as YYYY-MM-DD. */
  day: string;
  views: number;
  visitors: number;
};

export type Point = {
  /** YYYY-MM-DD for daily points, YYYY-MM for monthly ones. */
  key: string;
  views: number;
  visitors: number;
};

export type Series = { unit: "day" | "month"; points: Point[] };

/** Longest period, in days, that is still drawn day by day. */
export const MAX_DAILY_POINTS = 92;

const berlinFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function berlinDayOf(date: Date) {
  const parts: Record<string, string> = {};
  for (const part of berlinFormat.formatToParts(date)) parts[part.type] = part.value;
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function nextDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/**
 * One point per day from `fromDay` to `toDay`, zeros for days without rows
 * and no days after `today`. Long periods are summed up by month. Monthly
 * visitors are the daily visitors added up.
 */
export function buildSeries(
  rows: DayRow[],
  fromDay: string,
  toDay: string,
  today: string,
): Series {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const last = toDay < today ? toDay : today;
  const days: Point[] = [];
  for (let day = fromDay; day <= last; day = nextDay(day)) {
    const row = byDay.get(day);
    days.push({ key: day, views: row?.views ?? 0, visitors: row?.visitors ?? 0 });
  }
  if (days.length <= MAX_DAILY_POINTS) return { unit: "day", points: days };

  const months = new Map<string, Point>();
  for (const day of days) {
    const key = day.key.slice(0, 7);
    const month = months.get(key) ?? { key, views: 0, visitors: 0 };
    month.views += day.views;
    month.visitors += day.visitors;
    months.set(key, month);
  }
  return { unit: "month", points: [...months.values()] };
}

/** A count of one channel for a row: a day or a product. */
export type ChannelCount = { key: string; channel: string; count: number };

export type ChannelTable = {
  /** Only channels that occur, in the order of the campaign list. */
  channels: Campaign[];
  /** `counts` follows `channels`. */
  rows: { key: string; counts: number[] }[];
};

/**
 * Turns counts into a table with one column per channel. Names off the
 * campaign list are ignored. `month` adds days up by month.
 */
export function channelTable(
  counts: ChannelCount[],
  unit: Series["unit"] | "key" = "key",
): ChannelTable {
  const known = counts.filter((row) =>
    (campaigns as readonly string[]).includes(row.channel),
  );
  const channels = campaigns.filter((name) =>
    known.some((row) => row.channel === name),
  );
  const rows = new Map<string, number[]>();
  for (const { key, channel, count } of known) {
    const rowKey = unit === "month" ? key.slice(0, 7) : key;
    const values = rows.get(rowKey) ?? channels.map(() => 0);
    values[channels.indexOf(channel as Campaign)] += count;
    rows.set(rowKey, values);
  }
  return {
    channels,
    rows: [...rows]
      .map(([key, values]) => ({ key, counts: values }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  };
}

/** `part / whole`, or null when there is nothing to divide by. */
export function ratio(part: number, whole: number) {
  return whole > 0 ? part / whole : null;
}

const pageNames = new Map([
  ["/", "Home"],
  ["/account", "Account"],
  ["/account/orders", "Account orders"],
  ["/account/settings", "Account settings"],
  ["/cart", "Cart"],
  ["/checkout/success", "Checkout success"],
  ["/custom", "Custom wallpaper"],
  ["/forgot-password", "Forgot password"],
  ["/imprint", "Imprint"],
  ["/install", "Install guide"],
  ["/privacy", "Privacy"],
  ["/sign-in", "Sign in"],
  ["/sign-up", "Sign up"],
  ["/terms", "Terms"],
  ["/withdrawal", "Withdrawal"],
]);

/** Readable name of a normalised path; unknown paths stay as they are. */
export function labelPath(path: string) {
  const name = pageNames.get(path);
  if (name) return name;
  const match = /^\/(product|category)\/([^/]+)$/.exec(path);
  if (!match) return path;
  return `${match[1] === "product" ? "Product" : "Category"}: ${match[2]}`;
}

/**
 * Axis maximum: the next clean number that can be halved into a whole tick.
 */
export function niceMax(value: number) {
  if (value <= 2) return 2;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 6, 8, 10].find((step) => step * magnitude >= value)! * magnitude;
}
