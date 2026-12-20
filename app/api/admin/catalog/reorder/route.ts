import { adminRoute } from "@/lib/admin-action";
import { reorderScene, respond } from "@/lib/catalog-admin-service";

/** Moves a scene one step up or down in the catalog order. */
export const POST = adminRoute(({ body, audit }) =>
  respond(() => reorderScene(body, audit)),
);
