export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ensureAdmin } = await import("@/lib/admin");
  await ensureAdmin().catch((error) => {
    console.error("[admin] could not ensure admin account", error);
  });
}
