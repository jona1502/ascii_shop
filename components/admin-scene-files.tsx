"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  maxUploadBytes,
  parseUploadRequest,
} from "@/lib/catalog-upload";
import { adminApi } from "./admin-api";

export type FileRow = {
  key: string;
  state: "present" | "missing" | "error" | "not-configured";
  size?: number;
};

const stateText = {
  present: "In storage",
  missing: "Missing in storage",
  error: "Storage check failed",
  "not-configured": "Storage not configured",
} as const;

function megabytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

type Upload = { name: string; progress: number; error?: string; done?: boolean };

/** PUT to the presigned URL with progress; resolves to an error message or null. */
function putFile(
  url: string,
  headers: Record<string, string>,
  file: File,
  onProgress: (fraction: number) => void,
) {
  return new Promise<string | null>((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers))
      request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () =>
      resolve(
        request.status >= 200 && request.status < 300
          ? null
          : `Storage rejected the upload (${request.status}).`,
      );
    request.onerror = () =>
      resolve(
        "The upload to storage failed. Check the connection and the CORS settings of the bucket.",
      );
    request.send(file);
  });
}

/** Files of a scene: storage status, direct upload to the private bucket, removal. */
export function SceneFiles({
  slug,
  files,
  storageConfigured,
  hasOrders,
}: {
  slug: string;
  files: FileRow[];
  storageConfigured: boolean;
  /** The scene was ordered: its objects must stay in storage. */
  hasOrders: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);
  const [alsoDelete, setAlsoDelete] = useState(false);
  const [confirmSold, setConfirmSold] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  const update = (index: number, change: Partial<Upload>) =>
    setUploads((current) =>
      current.map((entry, i) => (i === index ? { ...entry, ...change } : entry)),
    );

  async function upload(selected: File[]) {
    setUploads(selected.map((file) => ({ name: file.name, progress: 0 })));
    let added = false;
    for (const [index, file] of selected.entries()) {
      const body = {
        slug,
        key: file.name,
        contentType: file.type,
        size: file.size,
      };
      // Same rules as the server, so mistakes show up before the upload.
      const checked = parseUploadRequest(body);
      if (!checked.ok) {
        update(index, { error: checked.error });
        continue;
      }
      const presigned = await adminApi<{
        url: string;
        headers: Record<string, string>;
      }>("POST", "/api/admin/catalog/files/presign", body);
      if (!presigned.ok) {
        update(index, { error: presigned.error });
        continue;
      }
      const problem = await putFile(
        presigned.data.url,
        presigned.data.headers,
        file,
        (progress) => update(index, { progress }),
      );
      if (problem) {
        update(index, { error: problem });
        continue;
      }
      const confirmed = await adminApi(
        "POST",
        "/api/admin/catalog/files/confirm",
        { slug, key: file.name },
      );
      if (!confirmed.ok) {
        update(index, { error: confirmed.error });
        continue;
      }
      added = true;
      update(index, { progress: 1, done: true });
    }
    if (input.current) input.current.value = "";
    if (added) router.refresh();
  }

  function cancel() {
    setRemoving(null);
    opener.current?.focus();
  }

  async function remove(key: string) {
    setBusy(true);
    setFailure("");
    const result = await adminApi<{ objectDeleted: boolean }>(
      "DELETE",
      "/api/admin/catalog/files",
      { slug, key, deleteObject: alsoDelete, confirmSold },
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.error);
      return;
    }
    if (alsoDelete && !result.data.objectDeleted)
      setFailure("The file was removed from the list, but not from storage.");
    setRemoving(null);
    setAlsoDelete(false);
    setConfirmSold(false);
    router.refresh();
  }

  return (
    <section className="max-w-2xl space-y-4" aria-labelledby="files-title">
      <h2 id="files-title" className="text-xl font-semibold">
        Files
      </h2>
      {!storageConfigured && (
        <p className="rounded-md bg-surface p-4 text-sm">
          File storage is not configured (R2 settings are missing). Uploads and
          storage checks are unavailable here.
        </p>
      )}
      {files.length === 0 ? (
        <p className="text-ink-mute">No files yet.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {files.map((file) => (
            <li key={file.key} className="space-y-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-all font-mono text-sm">{file.key}</p>
                  <p
                    className={`text-sm ${file.state === "missing" || file.state === "error" ? "text-danger" : "text-ink-mute"}`}
                  >
                    {stateText[file.state]}
                    {file.state === "present" &&
                      file.size !== undefined &&
                      ` · ${megabytes(file.size)}`}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary h-9 px-4 text-sm"
                  onClick={(event) => {
                    opener.current = event.currentTarget;
                    setRemoving(removing === file.key ? null : file.key);
                    setAlsoDelete(false);
                    setConfirmSold(false);
                    setFailure("");
                  }}
                  aria-expanded={removing === file.key}
                >
                  Remove<span className="sr-only"> {file.key}</span>
                </button>
              </div>
              {removing === file.key && (
                <div
                  role="group"
                  aria-label={`Remove ${file.key}`}
                  className="space-y-3 rounded-md bg-surface p-4 text-sm"
                  onKeyDown={(event) => event.key === "Escape" && cancel()}
                >
                  <p>
                    Remove <span className="font-mono">{file.key}</span> from
                    this scene? Customers who bought the scene lose it in newly
                    created download links.
                  </p>
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-action"
                      checked={alsoDelete}
                      disabled={hasOrders || !storageConfigured}
                      onChange={(event) => setAlsoDelete(event.target.checked)}
                    />
                    <span>
                      Also delete the file from storage
                      {hasOrders && (
                        <span className="block text-ink-mute">
                          Not possible: customers have bought this scene.
                        </span>
                      )}
                    </span>
                  </label>
                  {hasOrders && (
                    <label className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 accent-action"
                        checked={confirmSold}
                        onChange={(event) => setConfirmSold(event.target.checked)}
                      />
                      <span>
                        I understand that customers have bought this scene and
                        the file will be missing from newly created download
                        links.
                      </span>
                    </label>
                  )}
                  <div className="flex gap-3">
                    <button
                      type="button"
                      className="btn h-9 px-4 text-sm"
                      disabled={busy || (hasOrders && !confirmSold)}
                      onClick={() => remove(file.key)}
                    >
                      {busy ? "Removing…" : "Remove file"}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary h-9 px-4 text-sm"
                      autoFocus
                      onClick={cancel}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}

      <div className="space-y-2">
        <label htmlFor="file-upload" className="form-label">
          Upload files
        </label>
        <input
          ref={input}
          id="file-upload"
          type="file"
          multiple
          accept="video/mp4,image/png,.mp4,.png"
          disabled={!storageConfigured}
          aria-describedby="file-upload-hint"
          className="block w-full text-sm file:mr-4 file:h-9 file:rounded-sm file:border file:border-line-strong file:bg-canvas file:px-4 file:text-sm file:font-medium disabled:text-ink-faint"
          onChange={(event) => {
            const selected = Array.from(event.target.files ?? []);
            if (selected.length) void upload(selected);
          }}
        />
        <p id="file-upload-hint" className="text-sm text-ink-mute">
          .mp4 and .png up to {maxUploadBytes / 1024 / 1024} MB each. File
          names use letters, digits, dot, underscore and hyphen. Files go
          straight to the private bucket as{" "}
          <span className="font-mono">{slug}/&lt;name&gt;</span>. Uploading an
          existing name replaces the file. Previews come from
          scripts/sync-assets.
        </p>
      </div>
      {uploads.length > 0 && (
        <ul className="space-y-2 text-sm" aria-live="polite">
          {uploads.map((entry, index) => (
            <li key={`${entry.name}-${index}`}>
              <span className="font-mono">{entry.name}</span>
              {": "}
              {entry.error ? (
                <span role="alert" className="text-danger">
                  {entry.error}
                </span>
              ) : entry.done ? (
                <span className="text-success">Uploaded</span>
              ) : (
                <>
                  <progress
                    className="ml-2 h-2 w-40 align-middle"
                    value={entry.progress}
                    max={1}
                    aria-label={`Upload progress for ${entry.name}`}
                  />{" "}
                  {Math.round(entry.progress * 100)}%
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
