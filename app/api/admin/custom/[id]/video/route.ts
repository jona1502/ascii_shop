import { adminRoute } from "@/lib/admin-action";
import { presignVideo } from "@/lib/custom-files";

/**
 * An address the browser uploads one MP4 to. Body: { size: number }. The file
 * is attached with the next reply, or deleted by the daily cleanup.
 */
export const POST = adminRoute(async ({ params, body }) => {
  const result = await presignVideo(String(params.id), body.size);
  return result.ok
    ? { name: result.name, url: result.url }
    : Response.json({ error: result.error }, { status: 400 });
});
