export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ensureAdmin } = await import("@/lib/admin");
  await ensureAdmin().catch((error) => {
    console.error("[admin] could not ensure admin account", error);
  });
  try {
    const { ensureCatalog } = await import("@/lib/catalog-bootstrap");
    await ensureCatalog();
  } catch (error) {
    console.error("[catalog] could not import the catalog", error);
  }
  const { startBackupMonitor } = await import("@/lib/backup-monitor");
  startBackupMonitor();
  const { startCleanup } = await import("@/lib/cleanup-monitor");
  startCleanup();
}
