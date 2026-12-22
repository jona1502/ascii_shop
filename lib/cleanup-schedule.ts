// Pure rules for when the cleanup runs and how it is reported. No `@/` imports,
// so the tests load this file directly.
import { cleanupSettings, type CleanupConfig } from "./cleanup-rules.ts";
import { berlinDay } from "./page-view-rules.ts";

/** Row in the `Setting` table. The settings parsing ignores unknown keys. */
export const CLEANUP_STATUS_KEY = "cleanupStatus";

/** A run that has not reported for this long was interrupted. */
export const leaseMs = 5 * 60 * 1000;
export const retryMs = 60 * 60 * 1000;
export const cleanupStaleMs = 48 * 60 * 60 * 1000;
/** How far the clock of `web` may differ from the one of the database. */
export const maxClockSkewMs = 5 * 60 * 1000;

export type CleanupStatus = {
  /** First time the job looked. */
  since: string;
  /** The run in progress: `aliveAt` moves with every batch. */
  run?: { id: string; startedAt: string; aliveAt: string };
  /** Berlin day of the last complete run. */
  doneDay?: string;
  lastSuccessAt?: string;
  lastAttemptAt?: string;
  lastResult?: "ok" | "failed";
  /** Rule names and error codes only. */
  error?: string;
  /** Rows per rule of the last attempt. */
  deleted?: Record<string, number>;
};

export function parseCleanupStatus(value: unknown): CleanupStatus | null {
  if (!value || typeof value !== "object") return null;
  const status = value as CleanupStatus;
  return typeof status.since === "string" ? status : null;
}

/**
 * True while less than `ms` lies between the two, in either direction: a stamp
 * from a clock that was ahead must not block the runs until time catches up.
 */
const within = (now: Date, stamp: string, ms: number) =>
  Math.abs(now.getTime() - Date.parse(stamp)) < ms;

/**
 * True once per Berlin day: not after a complete run, not while another process
 * is running and not right after a failure.
 */
export function runDue(status: CleanupStatus | null, now: Date) {
  if (!status) return true;
  const today = berlinDay(now);
  if (status.doneDay === today) return false;
  if (status.run && within(now, status.run.aliveAt, leaseMs)) return false;
  const failedAt = status.lastResult === "failed" && status.lastAttemptAt;
  return !(
    failedAt &&
    berlinDay(new Date(failedAt)) === today &&
    within(now, failedAt, retryMs)
  );
}

export function finishRun(
  status: CleanupStatus,
  now: Date,
  result: {
    deleted: Record<string, number>;
    failed: { rule: string; error: string }[];
  },
): CleanupStatus {
  const time = now.toISOString();
  const base = { ...status, lastAttemptAt: time, deleted: result.deleted };
  const day = berlinDay(new Date(status.run?.startedAt ?? time));
  delete base.run;
  delete base.error;
  if (result.failed.length)
    return {
      ...base,
      lastResult: "failed",
      error: result.failed.map((f) => `${f.rule} (${f.error})`).join(", "),
    };
  return {
    ...base,
    // The day the run started for: it may end after midnight.
    doneDay: day,
    lastSuccessAt: time,
    lastResult: "ok",
  };
}

export type CleanupAssessment = {
  level: "pending" | "ok" | "invalid" | "failed" | "stale";
  detail: string;
};

const stamp = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

/** What the health page shows and when the operator is warned. */
export function assessCleanup(
  config: CleanupConfig,
  status: CleanupStatus | null,
  now: Date,
): CleanupAssessment {
  const settings = config.problems.length
    ? `Settings not applied: ${config.problems.join(" ")} `
    : "";
  const on = Object.entries(cleanupSettings)
    .filter(([setting]) => config.days[setting as keyof typeof cleanupSettings])
    .map(([, { name }]) => name);
  const optional = on.length
    ? `Optional rules on: ${on.join(", ")}.`
    : "Optional rules are off.";

  const success = status?.lastSuccessAt;
  const rows = Object.values(status?.deleted ?? {}).reduce((a, b) => a + b, 0);
  const last = success
    ? `Last complete run ${stamp(success)}` +
      (status!.lastResult === "ok" ? `, ${rows} ${rows === 1 ? "row" : "rows"}` : "")
    : "No complete run yet";
  const failure =
    status?.lastResult === "failed"
      ? `Last attempt ${stamp(status.lastAttemptAt!)} failed: ${status.error}. `
      : "";
  const detail = (text: string) => `${settings}${failure}${text}. ${optional}`;

  const reference = success ?? status?.since;
  if (reference && now.getTime() - Date.parse(reference) > cleanupStaleMs)
    return { level: "stale", detail: detail(`${last}, older than 48 hours`) };
  if (failure) return { level: "failed", detail: detail(last) };
  if (settings) return { level: "invalid", detail: detail(last) };
  return { level: success ? "ok" : "pending", detail: detail(last) };
}

export function cleanupNeedsAlert(level: CleanupAssessment["level"]) {
  return level === "failed" || level === "stale" || level === "invalid";
}
