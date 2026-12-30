import { getSession } from "@/lib/auth";
import { findAttachment } from "@/lib/custom-files";
import { contentDisposition, isFileType } from "@/lib/custom-file-rules";
import { getObject } from "@/lib/r2-admin";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

/**
 * One file of a chat, for the owner of the order and admins: shown in the chat,
 * or saved under its name with `?download`. It is streamed as it comes from the
 * storage, never held in memory, and unchanged. Ranges are passed on, so that a
 * video can be sought and a large download resumed.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const session = await getSession();
  const { file: id } = await params;
  const file = await findAttachment(id, session?.user ?? null);
  if (!file || !isFileType(file.contentType))
    return new Response("Not found.", { status: 404, headers });
  const range = /^bytes=(\d+-\d*|-\d+)$/.exec(
    request.headers.get("range") ?? "",
  )?.[0];
  const object = await getObject(file.key, range, request.signal);
  if (!object)
    return new Response("The file cannot be read right now.", {
      status: 502,
      headers,
    });
  return new Response(object.body, {
    status: object.contentRange ? 206 : 200,
    headers: {
      ...headers,
      "Accept-Ranges": "bytes",
      "Content-Type": file.contentType,
      // The name was made safe when the file was attached.
      "Content-Disposition": contentDisposition(
        new URL(request.url).searchParams.has("download") ||
          file.contentType === "application/zip"
          ? "attachment"
          : "inline",
        file.name,
      ),
      "Cross-Origin-Resource-Policy": "same-origin",
      ...(object.length !== undefined && {
        "Content-Length": String(object.length),
      }),
      ...(object.contentRange && { "Content-Range": object.contentRange }),
    },
  });
}
