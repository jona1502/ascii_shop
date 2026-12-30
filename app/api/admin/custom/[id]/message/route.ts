import { adminRoute } from "@/lib/admin-action";
import { sendMessage } from "@/lib/custom-chat";
import { sendFiles, type Upload } from "@/lib/custom-files";

const isUpload = (entry: unknown): entry is Upload => {
  const { upload, name } = (entry ?? {}) as Partial<Upload>;
  return typeof upload === "string" && typeof name === "string";
};

/**
 * A reply of the shop. Body: { body: string, files?: { upload, name }[] },
 * the files already in the storage, see the route "upload".
 */
export const POST = adminRoute(async ({ params, body }) => {
  const target = { customOrderId: String(params.id), author: "SHOP" as const };
  const { files } = body;
  if (files !== undefined && !(Array.isArray(files) && files.every(isUpload)))
    return Response.json({ error: "Invalid files." }, { status: 400 });
  const result = files?.length
    ? await sendFiles({ ...target, body: body.body, uploads: files })
    : await sendMessage({ ...target, body: body.body });
  return result.ok
    ? { ok: true }
    : Response.json({ error: result.error }, { status: 400 });
});
