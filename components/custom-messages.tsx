"use client";

import { useState } from "react";
import type { CustomAuthor } from "@prisma/client";
import type { ChatAttachment, ChatMessage } from "@/lib/custom-chat-rules";
import { sizeText } from "@/lib/custom-file-rules";

type Names = Record<CustomAuthor, string>;

const frame = "w-full rounded-sm border border-line bg-canvas object-contain";

/**
 * The files of a message: pictures and videos in boxes of fixed shape, so that
 * nothing jumps while they load, and each with its name, size and download.
 */
function Attachments({ files, from }: { files: ChatAttachment[]; from: string }) {
  if (!files.length) return null;
  return (
    <ul
      aria-label="Attachments"
      className={`mt-2 grid gap-3 ${files.length > 1 ? "sm:grid-cols-2" : ""}`}
    >
      {files.map((file, index) => {
        const url = `/api/custom/files/${file.id}`;
        const video = file.contentType === "video/mp4";
        const picture = file.contentType.startsWith("image/");
        const label = `${video ? "Video" : "Picture"} ${index + 1} of ${files.length} from ${from}`;
        return (
          <li key={file.id} className="min-w-0 self-end">
            {video && (
              <video
                src={url}
                controls
                playsInline
                preload="metadata"
                aria-label={label}
                className={`aspect-video ${frame}`}
              />
            )}
            {picture && (
              <a href={url} target="_blank" rel="noopener" className="block">
                {/* Private and checked per request: next/image cannot fetch it. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={label}
                  loading="lazy"
                  className={`aspect-video ${frame}`}
                />
              </a>
            )}
            <p className="flex items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 py-1">
                <span className="block truncate font-mono" title={file.name}>
                  {file.name}
                </span>
                <span className="block text-ink-mute">
                  {sizeText(file.size)}
                </span>
              </span>
              <a
                href={`${url}?download`}
                download={file.name}
                aria-label={`Download ${file.name}`}
                className="inline-flex min-h-11 items-center underline"
              >
                Download
              </a>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** One message. Its text stays text: no markup, no links. */
function Message({
  message,
  own,
  name,
}: {
  message: ChatMessage;
  own: boolean;
  name: string;
}) {
  return (
    <li
      data-author={message.author}
      className={`w-[88%] min-w-0 rounded-md border px-4 py-3 ${
        own
          ? "justify-self-end border-line bg-surface"
          : "justify-self-start border-line-control border-l-4 border-l-ink"
      }`}
    >
      <p className="text-sm text-ink-mute">
        <span className="font-semibold text-ink">{name}</span>
        {" · "}
        <time dateTime={message.at}>{message.time}</time>
      </p>
      {message.body && (
        <p className="mt-1 break-words whitespace-pre-wrap">{message.body}</p>
      )}
      <Attachments files={message.attachments} from={own ? "you" : name} />
    </li>
  );
}

/**
 * The chat, oldest first. Messages of the other side that arrive while the page
 * is open are announced to screen readers.
 */
export function CustomMessages({
  messages,
  me,
  names,
}: {
  messages: ChatMessage[];
  me: CustomAuthor;
  names: Names;
}) {
  const theirs = messages.filter((message) => message.author !== me);
  const [start] = useState(theirs.length);
  const latest = theirs.at(-1);
  return (
    <>
      {messages.length === 0 ? (
        <p className="text-ink-mute">No messages yet.</p>
      ) : (
        <ol aria-label="Messages" className="grid gap-3">
          {messages.map((message) => (
            <Message
              key={message.id}
              message={message}
              own={message.author === me}
              name={message.author === me ? "You" : names[message.author]}
            />
          ))}
        </ol>
      )}
      <p role="status" className="sr-only">
        {latest && theirs.length > start
          ? `New message from ${names[latest.author]}, ${latest.time}.`
          : ""}
      </p>
    </>
  );
}

export const chatNames: Names = { CUSTOMER: "Customer", SHOP: "ascii_shop" };
