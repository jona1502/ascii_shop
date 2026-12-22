// Server only: starts the daily cleanup in the web app, independent of visitors.
import { runDailyCleanup } from "./cleanup-daily";
import { cleanupConfig } from "./cleanup-rules";
import { prisma } from "./db";

/** After a restart: catches up a run that was missed. */
const FIRST_CHECK_MS = 15 * 1000;
/** So the run follows midnight in Berlin within this time. */
const INTERVAL_MS = 5 * 60 * 1000;

let busy = false;

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const result = await runDailyCleanup(prisma, { env: process.env });
    // Counts only, never rows.
    if (result) console.info("[cleanup] run", result);
  } catch (error) {
    console.error("[cleanup] could not run", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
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
