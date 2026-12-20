import { adminRoute } from "@/lib/admin-action";
import { confirmUpload, respond } from "@/lib/catalog-admin-service";

/** After the browser upload: checks the object and adds it to the scene's files. */
export const POST = adminRoute(({ body, audit }) =>
  respond(() => confirmUpload(body, audit)),
);
