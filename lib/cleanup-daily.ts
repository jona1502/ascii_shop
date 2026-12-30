// The daily run: claims the day in the database, so that several processes and
// restarts still give one run a day. The client is passed in. No `@/` imports.
import type { Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { cleanupConfig } from "./cleanup-rules.ts";
import {
  CLEANUP_STATUS_KEY as key,
  finishRun,
  maxClockSkewMs,
  parseCleanupStatus,
  runDue,
  type CleanupStatus,
} from "./cleanup-schedule.ts";
import { errorCode, runCleanup } from "./cleanup.ts";

export async function readCleanupStatus(db: Pick<PrismaClient, "setting">) {
  const row = await db.setting.findUnique({ where: { key } });
  return parseCleanupStatus(row?.value);
}

/**
 * Reads and writes the status while no other process can. `change` returns the
 * new status, or null to leave it. The result is true if it was written.
 */
function changeStatus(
  db: PrismaClient,
  change: (status: CleanupStatus | null) => CleanupStatus | null,
) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const next = change(await readCleanupStatus(tx));
    if (!next) return false;
    const value = next as Prisma.InputJsonValue;
    await tx.setting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
    return true;
  });
}

/** What a run reports. "clock" in `failed` is not a rule. */
type DailyResult = Parameters<typeof finishRun>[2] & { stopped: boolean };

/** A clock that is ahead would delete what is not due yet. */
async function clockSkewed(db: PrismaClient, now: Date) {
  const [row] = await db.$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
  return Math.abs(now.getTime() - row.now.getTime()) > maxClockSkewMs;
}

/**
 * Runs the cleanup if it is due, else returns null. A process that dies keeps
 * the day claimed until its lease ends; the next one then starts over, which
 * does no harm, because a run only deletes what is still due.
 */
export async function runDailyCleanup(
  db: PrismaClient,
  {
    env,
    clock = () => new Date(),
    batchSize,
    pauseMs,
    sweep,
  }: {
    /** Deletes stored files without attachment, see lib/custom-files.ts. */
    sweep?: (now: Date) => Promise<{ deleted: number; failed: number }>;
    env: Record<string, string | undefined>;
    clock?: () => Date;
    batchSize?: number;
    pauseMs?: number;
  },
): Promise<DailyResult | null> {
  const now = clock();
  // Cheap look first: most of the time there is nothing to do.
  if (!runDue(await readCleanupStatus(db), now)) return null;

  const id = randomUUID();
  const claimed = await changeStatus(db, (status) => {
    if (!runDue(status, now)) return null;
    const time = now.toISOString();
    return {
      ...(status ?? { since: time }),
      run: { id, startedAt: time, aliveAt: time },
    };
  });
  if (!claimed) return null;

  const result: DailyResult = (await clockSkewed(db, now))
    ? {
        deleted: {},
        failed: [{ rule: "clock", error: "CLOCK_SKEW" }],
        stopped: false,
      }
    : await runCleanup(db, {
        now,
        config: cleanupConfig(env),
        env,
        batchSize,
        pauseMs,
        onBatch: () =>
          changeStatus(db, (status) =>
            status?.run?.id === id
              ? {
                  ...status,
                  run: { ...status.run, aliveAt: clock().toISOString() },
                }
              : null,
          ),
      });
  if (sweep && !result.stopped && !result.failed.some((f) => f.rule === "clock")) {
    const rule = "pendingFiles";
    const report: DailyResult = result;
    try {
      const { deleted, failed } = await sweep(now);
      report.deleted[rule] = deleted;
      if (failed) report.failed.push({ rule, error: "STORAGE" });
    } catch (error) {
      report.failed.push({ rule, error: errorCode(error) });
    }
  }
  if (!result.stopped)
    await changeStatus(db, (status) =>
      status?.run?.id === id ? finishRun(status, clock(), result) : null,
    );
  return result;
}
