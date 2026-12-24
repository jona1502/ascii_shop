import { adminRoute } from "@/lib/admin-action";
import { importScene, respond } from "@/lib/catalog-admin-service";

/** Creates a draft from the description the upload command left in storage. */
export const POST = adminRoute(({ body, audit }) =>
  respond(() => importScene(body, audit)),
);
