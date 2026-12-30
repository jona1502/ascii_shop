"use client";

// Choosing and sending the files of a chat message. The server checks them
// again, this only tells the sender early.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { adminApi } from "@/components/admin-api";
import {
  selectionError,
  sizeText,
  typeOfName,
  type Author,
} from "@/lib/custom-file-rules";
import { attachmentLimits } from "@/lib/custom-order-rules";

type Chosen = { id: string; file: File; url: string };

/** The files picked for the next message, with their preview addresses. */
export function useChatFiles(author: Author) {
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const [error, setError] = useState("");
  const current = useRef(chosen);

  useEffect(() => {
    current.current = chosen;
  }, [chosen]);
  useEffect(
    () => () => current.current.forEach(({ url }) => URL.revokeObjectURL(url)),
    [],
  );

  function add(files: File[]) {
    const all = [...chosen.map((entry) => entry.file), ...files];
    const problem = selectionError(
      all.map((file) => ({
        // Browsers disagree about the type of a ZIP: the shop goes by name.
        type: author === "SHOP" ? (typeOfName(file.name) ?? "") : file.type,
        size: file.size,
      })),
      author,
    );
    setError(problem ?? "");
    if (problem) return;
    setChosen([
      ...chosen,
      ...files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
      })),
    ]);
  }

  function remove(id: string) {
    const gone = chosen.find((entry) => entry.id === id);
    if (gone) URL.revokeObjectURL(gone.url);
    setChosen(chosen.filter((entry) => entry.id !== id));
    setError("");
  }

  function clear() {
    chosen.forEach(({ url }) => URL.revokeObjectURL(url));
    setChosen([]);
    setError("");
  }

  return { author, chosen, error, add, remove, clear };
}

const subscribe = () => () => {};

/**
 * The file field with its previews. Nothing without JavaScript, where the form
 * sends text only.
 */
export function FileChoice({
  files,
  busy,
}: {
  files: ReturnType<typeof useChatFiles>;
  busy: boolean;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const input = useRef<HTMLInputElement>(null);
  if (!ready) return null;
  const shop = files.author === "SHOP";
  const { types, perMessage } = attachmentLimits[files.author];
  return (
    <div className="space-y-2">
      <label htmlFor="files" className="form-label">
        Attach files
      </label>
      <input
        ref={input}
        id="files"
        type="file"
        multiple
        accept={shop ? [...types, ".zip"].join(",") : types.join(",")}
        aria-describedby="files-hint"
        disabled={busy}
        className="block w-full min-w-0 text-sm file:mr-3 file:h-11 file:cursor-pointer file:rounded-sm file:border file:border-line-strong file:bg-canvas file:px-4 file:font-medium"
        onChange={(event) => {
          files.add(Array.from(event.target.files ?? []));
          // So that a removed file can be chosen again.
          event.target.value = "";
        }}
      />
      <p id="files-hint" className="text-sm text-ink-mute">
        {shop
          ? `Up to ${perMessage} files: PNG, JPEG, WebP, MP4 or ZIP, up to 500 MB each. Sent unchanged.`
          : `Up to ${perMessage} pictures: JPEG, PNG or WebP, up to 10 MB each. Location data is removed.`}
      </p>
      {files.chosen.length > 0 && (
        <ul
          aria-label="Selected files"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {files.chosen.map(({ id, file, url }, index) => (
            <li key={id} className="min-w-0 space-y-1">
              {file.type.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={url}
                  alt={`Selected picture ${index + 1}`}
                  className="aspect-video w-full rounded-sm border border-line bg-surface object-contain"
                />
              ) : file.type === "video/mp4" ? (
                <video
                  src={url}
                  muted
                  playsInline
                  preload="metadata"
                  aria-label={`Selected video ${index + 1}`}
                  className="aspect-video w-full rounded-sm border border-line bg-surface object-contain"
                />
              ) : (
                <div className="grid aspect-video place-items-center rounded-sm border border-line bg-surface font-mono text-sm text-ink-mute">
                  ZIP
                </div>
              )}
              {shop && (
                <p className="truncate font-mono text-xs" title={file.name}>
                  {file.name}
                </p>
              )}
              <p className="text-xs text-ink-mute">{sizeText(file.size)}</p>
              <button
                type="button"
                className="inline-flex min-h-11 items-center text-sm underline"
                aria-label={`Remove file ${index + 1}`}
                disabled={busy}
                onClick={() => {
                  files.remove(id);
                  // The button goes away with its file.
                  input.current?.focus();
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.error && (
        <p role="alert" className="text-sm text-danger">
          {files.error}
        </p>
      )}
    </div>
  );
}

export function UploadProgress({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <p className="flex items-center gap-3 text-sm text-ink-mute">
      <progress
        aria-label="Upload"
        max={1}
        value={value}
        className="h-2 w-48 accent-ink"
      />
      {value < 1 ? `${Math.round(value * 100)} %` : "Processing…"}
    </p>
  );
}

/** A request with upload progress. Resolves to an error message or null. */
function upload(
  method: "POST" | "PUT",
  url: string,
  body: XMLHttpRequestBodyInit,
  type: string | null,
  onProgress: (loaded: number) => void,
) {
  return new Promise<string | null>((resolve) => {
    const request = new XMLHttpRequest();
    request.open(method, url);
    if (type) request.setRequestHeader("Content-Type", type);
    request.upload.onprogress = (event) => onProgress(event.loaded);
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) return resolve(null);
      let error: string | undefined;
      try {
        error = JSON.parse(request.responseText).error;
      } catch {
        // Not from the shop: the proxy or the storage.
      }
      resolve(
        error ??
          (request.status === 413
            ? "The files are too large."
            : "The upload failed. Please try again."),
      );
    };
    request.onerror = () =>
      resolve("The upload failed. Check your connection and try again.");
    request.send(body);
  });
}

/** A message of the customer: the pictures go through the shop. */
export function sendPictures(
  url: string,
  body: string,
  files: File[],
  onProgress: (fraction: number) => void,
) {
  const form = new FormData();
  form.set("body", body);
  for (const file of files) form.append("file", file);
  const total = files.reduce((sum, file) => sum + file.size, 0) || 1;
  onProgress(0);
  return upload("POST", url, form, null, (loaded) =>
    onProgress(Math.min(loaded / total, 1)),
  );
}

/**
 * A reply of the shop with files: each goes straight to the storage, at an
 * address of `base`, then the message names them.
 */
export async function sendShopFiles(
  base: string,
  body: string,
  files: File[],
  onProgress: (fraction: number) => void,
) {
  const total = files.reduce((sum, file) => sum + file.size, 0) || 1;
  let done = 0;
  const sent: { upload: string; name: string }[] = [];
  onProgress(0);
  for (const file of files) {
    const target = await adminApi<{
      upload: string;
      type: string;
      url: string;
    }>("POST", `${base}/upload`, { name: file.name, size: file.size });
    if (!target.ok) return target.error;
    const error = await upload(
      "PUT",
      target.data.url,
      file,
      target.data.type,
      (loaded) => onProgress(Math.min((done + loaded) / total, 1)),
    );
    if (error) return `${file.name}: ${error}`;
    done += file.size;
    sent.push({ upload: target.data.upload, name: file.name });
  }
  const result = await adminApi("POST", `${base}/message`, {
    body,
    files: sent,
  });
  return result.ok ? null : result.error;
}
