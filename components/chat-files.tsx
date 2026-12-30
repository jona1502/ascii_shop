"use client";

// Choosing and sending the files of a chat message. The server checks them
// again, this only tells the sender early.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { adminApi } from "@/components/admin-api";
import { selectionError, type Author } from "@/lib/custom-file-rules";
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
    const problem = selectionError(
      [...chosen.map((entry) => entry.file), ...files],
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
  const videos = files.author === "SHOP";
  return (
    <div className="space-y-2">
      <label htmlFor="files" className="form-label">
        {videos ? "Add pictures or videos" : "Add pictures"}
      </label>
      <input
        ref={input}
        id="files"
        type="file"
        multiple
        accept={attachmentLimits[files.author].types.join(",")}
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
        {videos
          ? "Up to 4 files: JPEG, PNG or WebP up to 10 MB, MP4 up to 50 MB."
          : "Up to 4 pictures: JPEG, PNG or WebP, up to 10 MB each. Location data is removed."}
      </p>
      {files.chosen.length > 0 && (
        <ul
          aria-label="Selected files"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {files.chosen.map(({ id, file, url }, index) => (
            <li key={id} className="min-w-0 space-y-1">
              {file.type === "video/mp4" ? (
                <video
                  src={url}
                  muted
                  playsInline
                  preload="metadata"
                  aria-label={`Selected video ${index + 1}`}
                  className="aspect-4/3 w-full rounded-sm border border-line bg-surface object-contain"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={url}
                  alt={`Selected picture ${index + 1}`}
                  className="aspect-4/3 w-full rounded-sm border border-line bg-surface object-contain"
                />
              )}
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

/**
 * Sends one message with its files. Videos go straight to the storage first,
 * at the addresses of `videoUrl`.
 */
export async function sendWithFiles(
  url: string,
  body: string,
  files: File[],
  onProgress: (fraction: number) => void,
  videoUrl?: string,
) {
  const total = files.reduce((sum, file) => sum + file.size, 0) || 1;
  let done = 0;
  const progress = (loaded: number) =>
    onProgress(Math.min((done + loaded) / total, 1));
  const form = new FormData();
  form.set("body", body);
  onProgress(0);
  for (const file of files) {
    if (file.type !== "video/mp4" || !videoUrl) {
      form.append("file", file);
      continue;
    }
    const target = await adminApi<{ name: string; url: string }>(
      "POST",
      videoUrl,
      { size: file.size },
    );
    if (!target.ok) return target.error;
    const error = await upload(
      "PUT",
      target.data.url,
      file,
      "video/mp4",
      progress,
    );
    if (error) return error;
    done += file.size;
    form.append("video", target.data.name);
  }
  return upload("POST", url, form, null, progress);
}
