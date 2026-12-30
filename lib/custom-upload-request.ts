// Server only: reads a message with files from a multipart request.
import { messageBodyMaxBytes, readLimited } from "@/lib/custom-file-rules";

export type FilesForm =
  | {
      ok: true;
      body: string;
      pictures: { size: number; bytes: () => Promise<Uint8Array> }[];
      videos: string[];
    }
  | { ok: false; status: 400 | 413; error: string };

/** Fields: `body`, `file` (pictures) and `video` (names of `presignVideo`). */
export async function readFilesForm(request: Request): Promise<FilesForm> {
  const bytes = await readLimited(request, messageBodyMaxBytes);
  if (!bytes)
    return { ok: false, status: 413, error: "The files are too large." };
  let form: FormData;
  try {
    form = await new Response(bytes, {
      headers: {
        "content-type": request.headers.get("content-type") ?? "",
      },
    }).formData();
  } catch {
    return { ok: false, status: 400, error: "Invalid upload." };
  }
  const text = form.get("body");
  return {
    ok: true,
    body: typeof text === "string" ? text : "",
    pictures: form
      .getAll("file")
      .filter((entry) => entry instanceof File)
      .map((file) => ({
        size: file.size,
        bytes: async () => new Uint8Array(await file.arrayBuffer()),
      })),
    videos: form.getAll("video").filter((entry) => typeof entry === "string"),
  };
}
