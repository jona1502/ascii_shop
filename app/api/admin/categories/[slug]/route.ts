import { adminRoute } from "@/lib/admin-action";
import { respond } from "@/lib/catalog-admin-service";
import {
  deleteCategory,
  updateCategory,
} from "@/lib/category-admin-service";

/**
 * The slug is the last path segment. It is only looked up, so anything that
 * is no category answers 404.
 */
const slugOf = (request: Request) =>
  new URL(request.url).pathname.split("/").at(-1) ?? "";

/** Partial update of a category; a slug in the body is ignored. */
export const PATCH = adminRoute(({ request, body, audit }) =>
  respond(() => updateCategory(slugOf(request), body, audit)),
);

/** Deletes a category without scenes. */
export const DELETE = adminRoute(({ request, audit }) =>
  respond(() => deleteCategory(slugOf(request), audit)),
);
