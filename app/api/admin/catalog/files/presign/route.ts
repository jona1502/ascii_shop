import { adminRoute } from "@/lib/admin-action";
import { createUploadUrl, respond } from "@/lib/catalog-admin-service";

/** Returns a 15 minute URL for the browser to PUT one file to the private bucket. */
export const POST = adminRoute(({ body }) => respond(() => createUploadUrl(body)));
