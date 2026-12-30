// Pure rules for the files of a custom order chat. No `@/` imports, so the
// tests load this file directly and the browser checks a selection the same way.
import { attachmentLimits } from "./custom-order-rules.ts";

export type Author = "CUSTOMER" | "SHOP";

export type FileType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "video/mp4"
  | "application/zip";

/** The only types that are stored and served, with their extension. */
export const fileExtensions: Record<FileType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "application/zip": "zip",
};

export const isFileType = (type: string): type is FileType =>
  Object.hasOwn(fileExtensions, type);

/** The type a file of the shop has to be by its name, whatever the browser says. */
export function typeOfName(name: string): FileType | null {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  const found = Object.entries(fileExtensions).find(
    ([, value]) => value === (extension === "jpeg" ? "jpg" : extension),
  );
  return (found?.[0] as FileType | undefined) ?? null;
}

/**
 * A file name of the shop as the customer gets it: no path, no control or
 * invisible characters, not too long, and ending in what the file is.
 */
export function safeFileName(name: string, type: FileType) {
  const base = name
    .normalize("NFC")
    .split(/[/\\]/)
    .at(-1)!
    .replace(/[\p{Cc}\p{Cf}\p{Cs}"<>:;|?*]/gu, "")
    .trim();
  const own = typeOfName(base) === type ? /\.[a-z0-9]+$/i.exec(base)![0] : "";
  const stem = base
    .slice(0, base.length - own.length)
    .replace(/^[.\s]+/, "")
    .slice(0, 100)
    .trim();
  return `${stem || "file"}${own || `.${fileExtensions[type]}`}`;
}

/** The header, with the exact name for browsers that read more than ASCII. */
export function contentDisposition(
  kind: "inline" | "attachment",
  name: string,
) {
  const ascii = name.replace(/[^ -~]|["\\]/g, "_");
  const header = `${kind}; filename="${ascii}"`;
  if (ascii === name) return header;
  const exact = encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${header}; filename*=UTF-8''${exact}`;
}

export function sizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const imageMaxBytes = attachmentLimits.CUSTOMER.maxBytes;

/** Pictures of one message together with its text, as one request body. */
export const messageBodyMaxBytes =
  attachmentLimits.CUSTOMER.perMessage * imageMaxBytes + 1024 * 1024;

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
  if (has(0, 0x50, 0x4b, 0x03, 0x04)) return "application/zip";
  // QuickTime shares the box, its brand is "qt  ".
  if (text(4, "ftyp") && !text(8, "qt  ")) return "video/mp4";
  return null;
}

/** Why the files of one message cannot be sent, or null. */
export function selectionError(
  files: readonly { type: string; size: number }[],
  author: Author,
) {
  const { perMessage, maxBytes, types } = attachmentLimits[author];
  if (files.length > perMessage)
    return `Please send at most ${perMessage} files in one message.`;
  for (const [index, { type, size }] of files.entries()) {
    const file = `File ${index + 1}`;
    if (!(types as readonly string[]).includes(type))
      return author === "SHOP"
        ? `${file}: only PNG, JPEG, WebP, MP4 and ZIP files can be sent.`
        : `${file}: only JPEG, PNG and WebP pictures can be sent.`;
    if (!size) return `${file} is empty.`;
    if (size > maxBytes)
      return `${file} is too large (limit ${maxBytes / 1024 / 1024} MB).`;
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
