import { adminRoute } from "@/lib/admin-action";
import { presignFile } from "@/lib/custom-files";

/**
 * An address the browser uploads one file to. Body: { name: string, size:
 * number }. The file is attached with the next reply, or deleted by the daily
 * cleanup.
 */
export const POST = adminRoute(async ({ params, body }) => {
  const result = await presignFile(String(params.id), body.name, body.size);
  return result.ok
    ? { upload: result.upload, type: result.type, url: result.url }
    : Response.json({ error: result.error }, { status: 400 });
});
