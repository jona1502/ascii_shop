// Pure rules for the database backups. No app imports: the scripts and the
// tests load this file directly.

/** Row in the `Setting` table. The settings parsing ignores unknown keys. */
export const BACKUP_STATUS_KEY = "backupStatus";
export const BACKUP_HOUR_UTC = 2;
export const STALE_AFTER_MS = 48 * 60 * 60 * 1000;

type Env = Record<string, string | undefined>;

export type BackupConfig =
  | { state: "off" }
  | { state: "invalid"; problem: string }
  | {
      state: "ready";
      accountId: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      recipient: string;
    };

const ownVariables = [
  "BACKUP_AGE_RECIPIENT",
  "BACKUP_R2_BUCKET",
  "BACKUP_R2_ACCESS_KEY_ID",
  "BACKUP_R2_SECRET_ACCESS_KEY",
];

const bucketName = (value: string | undefined) =>
  (value ?? "").trim().toLowerCase();

/**
 * Off without any backup variable. Problems name variables, never values.
 */
export function backupConfig(env: Env): BackupConfig {
  if (!ownVariables.some((name) => env[name])) return { state: "off" };
  const missing = [...ownVariables, "R2_ACCOUNT_ID", "DATABASE_URL"].filter(
    (name) => !env[name],
  );
  if (missing.length)
    return { state: "invalid", problem: `missing ${missing.join(", ")}` };
  const recipient = env.BACKUP_AGE_RECIPIENT!.trim();
  if (!/^age1[0-9a-z]{58,}$/.test(recipient))
    return {
      state: "invalid",
      problem: "BACKUP_AGE_RECIPIENT is not an age public key (age1...)",
    };
  const bucket = env.BACKUP_R2_BUCKET!.trim();
  if (
    [env.R2_BUCKET_PRIVATE, env.R2_BUCKET_PUBLIC]
      .map(bucketName)
      .includes(bucketName(bucket))
  )
    return {
      state: "invalid",
      problem: "BACKUP_R2_BUCKET must not be a customer file bucket",
    };
  return {
    state: "ready",
    accountId: env.R2_ACCOUNT_ID!,
    bucket,
    accessKeyId: env.BACKUP_R2_ACCESS_KEY_ID!,
    secretAccessKey: env.BACKUP_R2_SECRET_ACCESS_KEY!,
    recipient,
  };
}

export function backupObjectKey(now: Date) {
  return `backups/ascii-shop-${now.toISOString().replace(/[:.]/g, "-")}.dump.age`;
}

/** True if the bytes start like an age file, so nothing else gets uploaded. */
export function isAgeFile(head: Uint8Array) {
  const magic = "age-encryption.org/v1\n";
  return new TextDecoder().decode(head.subarray(0, magic.length)) === magic;
}

export function nextRun(now: Date) {
  const run = new Date(now);
  run.setUTCHours(BACKUP_HOUR_UTC, 0, 0, 0);
  if (run <= now) run.setUTCDate(run.getUTCDate() + 1);
  return run;
}

export type BackupStatus = {
  /** First time a configured setup was seen. */
  since: string;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  lastResult?: "ok" | "failed";
  /** Short text written by the backup script, never a provider message. */
  error?: string;
};

export function parseStatus(value: unknown): BackupStatus | null {
  if (!value || typeof value !== "object") return null;
  const status = value as BackupStatus;
  return typeof status.since === "string" ? status : null;
}

export function recordAttempt(
  previous: BackupStatus | null,
  now: Date,
  outcome: { ok: true } | { ok: false; error: string },
): BackupStatus {
  const time = now.toISOString();
  return {
    since: previous?.since ?? time,
    lastAttemptAt: time,
    ...(outcome.ok
      ? { lastSuccessAt: time, lastResult: "ok" }
      : {
          ...(previous?.lastSuccessAt && {
            lastSuccessAt: previous.lastSuccessAt,
          }),
          lastResult: "failed",
          error: outcome.error,
        }),
  };
}

/** True if no backup succeeded since the latest scheduled time. */
export function catchUpDue(status: BackupStatus | null, now: Date) {
  if (!status?.lastSuccessAt) return true;
  const previousRun = nextRun(now).getTime() - 24 * 60 * 60 * 1000;
  return Date.parse(status.lastSuccessAt) < previousRun;
}

/** libpq variables, so the password never appears in a command line. */
export function connectionEnv(databaseUrl: string) {
  const url = new URL(databaseUrl);
  if (!["postgresql:", "postgres:"].includes(url.protocol))
    throw new Error("Die URL muss eine PostgreSQL-Verbindungs-URL sein.");
  const env: Record<string, string> = {
    PGHOST:
      url.searchParams.get("host") || url.hostname.replace(/^\[|\]$/g, ""),
    PGPORT: url.port || "5432",
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
  };
  for (const [parameter, variable] of Object.entries({
    sslmode: "PGSSLMODE",
    sslrootcert: "PGSSLROOTCERT",
    sslcert: "PGSSLCERT",
    sslkey: "PGSSLKEY",
  })) {
    const value = url.searchParams.get(parameter);
    if (value) env[variable] = value;
  }
  return env;
}

export type BackupAssessment = {
  level: "off" | "invalid" | "pending" | "ok" | "failed" | "stale";
  detail: string;
};

const stamp = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

/** What the health page shows and when the operator is warned. */
export function assessBackup(
  config: BackupConfig | { state: "ready" },
  status: BackupStatus | null,
  now: Date,
): BackupAssessment {
  if (config.state === "off")
    return { level: "off", detail: "Not configured, backups are off" };
  if (config.state === "invalid")
    return { level: "invalid", detail: `Not running: ${config.problem}` };

  const success = status?.lastSuccessAt;
  const last = success
    ? `Last successful backup ${stamp(success)}`
    : "No successful backup yet";
  const attempt = status?.lastAttemptAt
    ? ` ${stamp(status.lastAttemptAt)}`
    : "";
  const failure =
    status?.lastResult === "failed"
      ? `Last attempt${attempt} failed: ${status.error ?? "unknown error"}. `
      : "";
  const reference = success ?? status?.since;
  if (reference && now.getTime() - Date.parse(reference) > STALE_AFTER_MS)
    return {
      level: "stale",
      detail: `${failure}${last}, older than 48 hours`,
    };
  if (failure) return { level: "failed", detail: failure + last };
  if (!success)
    return { level: "pending", detail: "Configured, no backup yet" };
  return { level: "ok", detail: last };
}
