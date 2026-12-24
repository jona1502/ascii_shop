import { adminRoute } from "@/lib/admin-action";
import { importScene, respond } from "@/lib/catalog-admin-service";

/**
 * Creates a scene from the description the upload command left in storage: a
 * draft, or a live scene with `publish: true`.
 */
export const POST = adminRoute(({ body, audit }) =>
  respond(() => importScene(body, audit)),
);
