import { adminRoute } from "@/lib/admin-action";
import { createScene, respond } from "@/lib/catalog-admin-service";

/** Creates a scene. The slug is set here and never changes afterwards. */
export const POST = adminRoute(({ body, audit }) =>
  respond(() => createScene(body, audit)),
);
