// Server only: the web app watches the backups, so that a backup service that
// never runs is noticed too.
import { assessBackup, backupConfig } from "./backup-rules";
import { ensureBackupStatus } from "./backup-status";
import { prisma } from "./db";
import { notifyOperator } from "./notify";
import { backupNeedsAlert } from "./notify-rules";

const FIRST_CHECK_MS = 2 * 60 * 1000;
const INTERVAL_MS = 15 * 60 * 1000;

async function check() {
  const config = backupConfig(process.env);
  const now = new Date();
  const status =
    config.state === "ready" ? await ensureBackupStatus(prisma, now) : null;
  const { level, detail } = assessBackup(config, status, now);
  if (backupNeedsAlert(level)) notifyOperator("backup", { backup: detail });
}

export function startBackupMonitor() {
  if (backupConfig(process.env).state === "off") {
    console.info("[backup] not configured, backups are off");
    return;
  }
  const run = () =>
    check().catch((error) => {
      console.error("[backup] could not check the backup state", {
        error: error instanceof Error ? error.name : "Unknown error",
      });
    });
  setTimeout(run, FIRST_CHECK_MS).unref();
  setInterval(run, INTERVAL_MS).unref();
}
