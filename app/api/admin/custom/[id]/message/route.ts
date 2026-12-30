import { adminRoute } from "@/lib/admin-action";
import { sendMessage } from "@/lib/custom-chat";
import { sendFiles } from "@/lib/custom-files";
import { readFilesForm } from "@/lib/custom-upload-request";

const answer = (error: string, status = 400) =>
  Response.json({ error }, { status });

/**
 * A reply of the shop. Body: { body: string }, or multipart with files, see
 * `readFilesForm`.
 */
export const POST = adminRoute(
  async ({ request, params, body }) => {
    const target = {
      customOrderId: String(params.id),
      author: "SHOP" as const,
    };
    let result;
    if (request.headers.get("content-type")?.startsWith("multipart/")) {
      const form = await readFilesForm(request);
      if (!form.ok) return answer(form.error, form.status);
      const { pictures, videos } = form;
      result = await sendFiles({
        ...target,
        body: form.body,
        pictures,
        videos,
      });
    } else result = await sendMessage({ ...target, body: body.body });
    return result.ok ? { ok: true } : answer(result.error);
  },
  { multipart: true },
);
