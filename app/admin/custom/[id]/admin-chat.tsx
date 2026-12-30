"use client";

import { useState, type FormEvent } from "react";
import { adminApi } from "@/components/admin-api";
import {
  FileChoice,
  sendWithFiles,
  UploadProgress,
  useChatFiles,
} from "@/components/chat-files";
import { chatNames, CustomMessages } from "@/components/custom-messages";
import { StatusMessage } from "@/components/status-message";
import { useChat } from "@/components/use-chat";
import {
  shopActions,
  shopMoves,
  type ChatView,
  type ShopAction,
} from "@/lib/custom-chat-rules";
import { adminStatusLabels, maxLengths } from "@/lib/custom-order-rules";

export function AdminChat({ id, initial }: { id: string; initial: ChatView }) {
  const url = `/api/admin/custom/${id}`;
  const { view, refresh } = useChat(url, `${url}/read`, initial);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const files = useChatFiles("SHOP");
  const [progress, setProgress] = useState<number | null>(null);

  async function run(path: string, payload: object, success: string) {
    setBusy(true);
    setError("");
    // Cleared first, so the same message shows again.
    setNotice("");
    const result = await adminApi("POST", `${url}/${path}`, payload);
    setBusy(false);
    if (result.ok) setNotice(success);
    else setError(result.error);
    refresh();
    return result.ok;
  }

  async function reply(event: FormEvent) {
    event.preventDefault();
    if (!files.chosen.length) {
      if (await run("message", { body }, "Reply sent.")) setBody("");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    const failure = await sendWithFiles(
      `${url}/message`,
      body,
      files.chosen.map((entry) => entry.file),
      setProgress,
      `${url}/video`,
    );
    setBusy(false);
    setProgress(null);
    if (failure) setError(failure);
    else {
      setBody("");
      files.clear();
      setNotice("Reply sent.");
    }
    refresh();
  }

  const move = (action: ShopAction) =>
    run(
      "status",
      { action },
      action === "preview" ? "Preview marked ready." : "Back in progress.",
    );

  return (
    <section aria-labelledby="chat-title" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="chat-title" className="text-xl font-semibold">
          Chat
        </h2>
        <p className="rounded-pill border border-line-strong px-3 py-1 text-sm font-medium">
          {adminStatusLabels[view.status]}
        </p>
        {shopActions(view.status, view.locked).map((action) => (
          <button
            key={action}
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => move(action)}
          >
            {shopMoves[action].label}
          </button>
        ))}
      </div>
      {view.locked && (
        <p className="text-sm text-ink-mute">
          {view.locked === "ERASED"
            ? "The account was deleted or anonymized: this chat is closed. Refund the order if it was not delivered."
            : `The order is ${view.locked.toLowerCase()}: the customer can no longer write.`}
        </p>
      )}
      <CustomMessages messages={view.messages} me="SHOP" names={chatNames} />
      {view.locked !== "ERASED" && (
        <form onSubmit={reply} className="space-y-2">
          <label htmlFor="reply" className="form-label">
            Your reply
          </label>
          <textarea
            id="reply"
            className="field h-32 py-2"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={maxLengths.message}
            required={!files.chosen.length}
          />
          <FileChoice files={files} busy={busy} />
          <button className="btn" disabled={busy}>
            Send reply
          </button>
          <UploadProgress value={progress} />
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <StatusMessage>{notice}</StatusMessage>
    </section>
  );
}
