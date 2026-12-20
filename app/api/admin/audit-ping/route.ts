import { adminRoute } from "@/lib/admin-action";

/** Proves the admin route pattern end to end: it only writes an audit entry. */
export const POST = adminRoute(async ({ audit }) => {
  await audit({ action: "admin.ping" });
  return { ok: true };
});
