"use client";

import {
  useActionState,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  FileChoice,
  sendWithFiles,
  UploadProgress,
  useChatFiles,
} from "@/components/chat-files";
import { chatNames, CustomMessages } from "@/components/custom-messages";
import { StatusMessage } from "@/components/status-message";
import { useChat } from "@/components/use-chat";
import type { ChatView } from "@/lib/custom-chat-rules";
import { maxLengths } from "@/lib/custom-order-rules";
import { send } from "./actions";

function statusLine({ status, locked }: ChatView) {
  if (locked === "REFUNDED")
    return "This order was refunded. You can still read the chat, but no longer write.";
  if (locked === "DISPUTED")
    return "The payment of this order is disputed. You can read the chat, but not write for now.";
  if (status === "DELIVERED")
    return "This order is done. You can still write to us here.";
  return null;
}

export function CustomChat({
  id,
  initial,
  brief,
}: {
  id: string;
  initial: ChatView;
  brief: ReactNode;
}) {
  const url = `/api/account/custom/${id}`;
  const { view, refresh } = useChat(url, url, initial);
  const [sent, sendAction, sending] = useActionState(send, {
    body: "",
    sent: 0,
  });
  const files = useChatFiles("CUSTOMER");
  const [progress, setProgress] = useState<number | null>(null);
  const [upload, setUpload] = useState<{ error?: string; sent?: boolean }>({});
  const uploading = progress !== null;
  const error = upload.error ?? sent.error;

  // Text alone goes through the action, which also works without JavaScript.
  async function submit(event: FormEvent<HTMLFormElement>) {
    if (!files.chosen.length) return setUpload({});
    event.preventDefault();
    if (uploading) return;
    const field = event.currentTarget.elements.namedItem(
      "body",
    ) as HTMLTextAreaElement;
    setUpload({});
    const failure = await sendWithFiles(
      `${url}/message`,
      field.value,
      files.chosen.map((entry) => entry.file),
      setProgress,
    );
    setProgress(null);
    if (failure) return setUpload({ error: failure });
    field.value = "";
    files.clear();
    setUpload({ sent: true });
    refresh();
  }

  useEffect(() => {
    if (sent.sent) refresh();
  }, [sent.sent, refresh]);

  const line = statusLine(view);

  return (
    <>
      <div className="space-y-2">
        <h1>Custom wallpaper</h1>
        {line && <p className="text-ink-mute">{line}</p>}
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,48rem)_minmax(0,24rem)] lg:gap-12">
        <div className="min-w-0 lg:col-start-2 lg:row-start-1">{brief}</div>
        <section
          aria-labelledby="chat-title"
          className="grid min-w-0 gap-4 lg:col-start-1 lg:row-start-1"
        >
          <h2 id="chat-title" className="text-lg font-semibold">
            Chat
          </h2>
          <CustomMessages
            messages={view.messages}
            me="CUSTOMER"
            names={chatNames}
          />

          {!view.locked && (
            <form
              action={sendAction}
              onSubmit={submit}
              className="space-y-2"
            >
              <input type="hidden" name="id" value={id} />
              <label htmlFor="body" className="form-label">
                Your message
              </label>
              <textarea
                id="body"
                name="body"
                className="field h-32 py-2"
                defaultValue={sent.body}
                maxLength={maxLengths.message}
                // Pictures may go without a text.
                required={!files.chosen.length}
                aria-describedby={error ? "body-error" : undefined}
                aria-invalid={error ? true : undefined}
              />
              <FileChoice files={files} busy={uploading} />
              <button
                className="btn-secondary"
                disabled={sending}
                aria-disabled={uploading || undefined}
              >
                Send
              </button>
              <UploadProgress value={progress} />
              {error && (
                <p id="body-error" role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <StatusMessage>
                {!uploading && !error && (upload.sent || sent.sent)
                  ? "Message sent."
                  : ""}
              </StatusMessage>
            </form>
          )}
        </section>
      </div>
    </>
  );
}
