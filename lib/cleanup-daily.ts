// The daily run: claims the day in the database, so that several processes and
// restarts still give one run a day. The client is passed in. No `@/` imports.
import type { Prisma, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { cleanupConfig } from "./cleanup-rules.ts";
import {
  CLEANUP_STATUS_KEY as key,
  finishRun,
  parseCleanupStatus,
  runDue,
  type CleanupStatus,
} from "./cleanup-schedule.ts";
import { runCleanup, type CleanupResult } from "./cleanup.ts";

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
  }: {
    env: Record<string, string | undefined>;
    clock?: () => Date;
    batchSize?: number;
    pauseMs?: number;
  },
): Promise<CleanupResult | null> {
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

  const result = await runCleanup(db, {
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
  if (!result.stopped)
    await changeStatus(db, (status) =>
      status?.run?.id === id ? finishRun(status, clock(), result) : null,
    );
  return result;
}
