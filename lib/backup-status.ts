// Stores the backup status. The client is passed in, so that the web app and
// the scripts can share this file.
import type { PrismaClient } from "@prisma/client";
import {
  BACKUP_STATUS_KEY as key,
  parseStatus,
  type BackupStatus,
} from "./backup-rules.ts";

type Db = Pick<PrismaClient, "setting">;

export async function readBackupStatus(db: Db) {
  const row = await db.setting.findUnique({ where: { key } });
  return parseStatus(row?.value);
}

export async function writeBackupStatus(db: Db, status: BackupStatus) {
  await db.setting.upsert({
    where: { key },
    create: { key, value: status },
    update: { value: status },
  });
}

/**
 * Remembers since when backups are expected, so that a run that never happens
 * is reported as overdue.
 */
export async function ensureBackupStatus(db: Db, now: Date) {
  await db.setting.createMany({
    data: [{ key, value: { since: now.toISOString() } }],
    skipDuplicates: true,
  });
  return readBackupStatus(db);
}
