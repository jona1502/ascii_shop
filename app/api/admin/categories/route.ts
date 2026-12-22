import { adminRoute } from "@/lib/admin-action";
import { respond } from "@/lib/catalog-admin-service";
import { createCategory } from "@/lib/category-admin-service";

/** Creates a category. */
export const POST = adminRoute(({ body, audit }) =>
  respond(() => createCategory(body, audit)),
);
