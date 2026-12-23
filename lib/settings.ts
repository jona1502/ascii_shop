import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  defaultSettings,
  parseSettings,
  type Settings,
} from "@/lib/settings-rules";

/** True if the most recent load in this process fell back to the defaults. */
let lastLoadUsedFallback = false;
export const settingsFellBack = () => lastLoadUsedFallback;

/**
 * Reads the settings straight from the database, or returns null and logs if it
 * cannot. For callers to whom "unknown" is not the same as a default.
 */
export async function readSettings(): Promise<Settings | null> {
  try {
    const settings = parseSettings(await prisma.setting.findMany());
    lastLoadUsedFallback = false;
    return settings;
  } catch (error) {
    console.error("[settings] read failed, using defaults", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    lastLoadUsedFallback = true;
    return null;
  }
}

/** As `readSettings`, with the safe defaults (shop open, no banner) instead. */
export async function loadSettings(): Promise<Settings> {
  return (await readSettings()) ?? defaultSettings;
}

/** Once per request in server components (React cache). Route handlers call `loadSettings`. */
export const getReadableSettings = cache(readSettings);
export const getSettings = async () =>
  (await getReadableSettings()) ?? defaultSettings;

/** Upserts the given keys in one transaction; returns the settings before and after. */
export async function saveSettings(
  update: Partial<Settings>,
  adminId: string,
  audit: (before: Settings, after: Settings, tx: Prisma.TransactionClient) => Promise<void>,
) {
  return prisma.$transaction(async (tx) => {
    const before = parseSettings(await tx.setting.findMany());
    for (const [key, value] of Object.entries(update)) {
      await tx.setting.upsert({
        where: { key },
        create: { key, value, updatedBy: adminId },
        update: { value, updatedBy: adminId },
      });
    }
    const after = { ...before, ...update };
    await audit(before, after, tx);
    return { before, after };
  });
}
