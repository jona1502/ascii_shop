// Pure rules for the files of a custom order chat. No `@/` imports, so the
// tests load this file directly and the browser checks a selection the same way.
import { attachmentLimits } from "./custom-order-rules.ts";

export type Author = "CUSTOMER" | "SHOP";

export type FileType = "image/jpeg" | "image/png" | "image/webp" | "video/mp4";

/** The only types that are stored and served, with their extension. */
export const fileExtensions: Record<FileType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
};

export const isFileType = (type: string): type is FileType =>
  Object.hasOwn(fileExtensions, type);

export const imageMaxBytes = attachmentLimits.CUSTOMER.maxBytes;
export const videoMaxBytes = attachmentLimits.SHOP.maxBytes;

/** Pictures of one message together with its text, as one request body. */
export const messageBodyMaxBytes =
  attachmentLimits.perMessage * imageMaxBytes + 1024 * 1024;

/** The bytes that show what a file is, at most this many. */
export const sniffLength = 12;

/** The type by content, whatever the name or the browser claims. */
export function sniffType(bytes: Uint8Array): FileType | null {
  const has = (offset: number, ...expected: number[]) =>
    expected.every((byte, index) => bytes[offset + index] === byte);
  const text = (offset: number, value: string) =>
    has(offset, ...Array.from(value, (char) => char.charCodeAt(0)));
  if (has(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (has(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    return "image/png";
  if (text(0, "RIFF") && text(8, "WEBP")) return "image/webp";
  // QuickTime shares the box, its brand is "qt  ".
  if (text(4, "ftyp") && !text(8, "qt  ")) return "video/mp4";
  return null;
}

/** Why the files of one message cannot be sent, or null. */
export function selectionError(
  files: readonly { type: string; size: number }[],
  author: Author,
) {
  const { perMessage } = attachmentLimits;
  if (files.length > perMessage)
    return `Please send at most ${perMessage} files in one message.`;
  const types: readonly string[] = attachmentLimits[author].types;
  for (const [index, { type, size }] of files.entries()) {
    const file = `File ${index + 1}`;
    if (!types.includes(type))
      return author === "SHOP"
        ? `${file}: only JPEG, PNG, WebP and MP4 files can be sent.`
        : `${file}: only JPEG, PNG and WebP pictures can be sent.`;
    if (!size) return `${file} is empty.`;
    const limit = type === "video/mp4" ? videoMaxBytes : imageMaxBytes;
    if (size > limit)
      return `${file} is too large (limit ${limit / 1024 / 1024} MB).`;
  }
  return null;
}

/**
 * The body of a request, or null once it is longer than `maxBytes`. Never holds
 * more than that in memory.
 */
export async function readLimited(request: Request, maxBytes: number) {
  if (Number(request.headers.get("content-length")) > maxBytes) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}
