// Server only: starts the daily cleanup in the web app, independent of visitors.
import { readCleanupStatus, runDailyCleanup } from "./cleanup-daily";
import { cleanupConfig } from "./cleanup-rules";
import { assessCleanup, cleanupNeedsAlert } from "./cleanup-schedule";
import { sweepFiles } from "./custom-files";
import { prisma } from "./db";
import { notifyOperator } from "./notify";

/** After a restart: catches up a run that was missed. */
const FIRST_CHECK_MS = 15 * 1000;
/** So the run follows midnight in Berlin within this time. */
const INTERVAL_MS = 5 * 60 * 1000;

let busy = false;

const logFailure = (message: string) => (error: unknown) =>
  console.error(`[cleanup] ${message}`, {
    error: error instanceof Error ? error.name : "Unknown error",
  });

/** Also without a run: a job that stopped or a broken setting is mailed. */
async function warn() {
  const { level, detail } = assessCleanup(
    cleanupConfig(process.env),
    await readCleanupStatus(prisma),
    new Date(),
  );
  if (cleanupNeedsAlert(level))
    notifyOperator("cleanup", { cleanup: detail });
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const result = await runDailyCleanup(prisma, {
      env: process.env,
      sweep: (now) => sweepFiles(now),
    }).catch(logFailure("could not run"));
    // Counts only, never rows.
    if (result) console.info("[cleanup] run", result);
    await warn().catch(logFailure("could not check the state"));
  } finally {
    busy = false;
  }
}

export function startCleanup() {
  for (const problem of cleanupConfig(process.env).problems)
    console.error(`[cleanup] ${problem}`);
  setTimeout(tick, FIRST_CHECK_MS).unref();
  setInterval(tick, INTERVAL_MS).unref();
}
