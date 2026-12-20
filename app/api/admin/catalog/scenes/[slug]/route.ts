import { adminRoute } from "@/lib/admin-action";
import { slugError } from "@/lib/catalog-admin";
import { deleteScene, respond, updateScene } from "@/lib/catalog-admin-service";

/** The slug is the last path segment (adminRoute does not pass route params). */
function slugOf(request: Request) {
  const slug = decodeURIComponent(
    new URL(request.url).pathname.split("/").at(-1) ?? "",
  );
  return slugError(slug) === null ? slug : null;
}

const notFound = () => Response.json({ error: "Scene not found." }, { status: 404 });

/** Partial update of a scene's fields; a slug in the body is ignored. */
export const PATCH = adminRoute(async ({ request, body, audit }) => {
  const slug = slugOf(request);
  return slug ? respond(() => updateScene(slug, body, audit)) : notFound();
});

/** Deletes a scene that was never ordered; ordered scenes must be archived. */
export const DELETE = adminRoute(async ({ request, audit }) => {
  const slug = slugOf(request);
  return slug ? respond(() => deleteScene(slug, audit)) : notFound();
});
