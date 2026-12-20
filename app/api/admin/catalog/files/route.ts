import { adminRoute } from "@/lib/admin-action";
import { removeFile, respond } from "@/lib/catalog-admin-service";

/** Removes a file from a scene; optionally deletes the object if never sold. */
export const DELETE = adminRoute(({ body, audit }) =>
  respond(() => removeFile(body, audit)),
);
