import { adminRoute } from "@/lib/admin-action";
import { respond } from "@/lib/catalog-admin-service";
import { reorderCategory } from "@/lib/category-admin-service";

/** Moves a category one step up or down. */
export const POST = adminRoute(({ body, audit }) =>
  respond(() => reorderCategory(body, audit)),
);
