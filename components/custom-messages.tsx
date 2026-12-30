"use client";

import { useState } from "react";
import type { CustomAuthor } from "@prisma/client";
import type { ChatMessage } from "@/lib/custom-chat-rules";

type Names = Record<CustomAuthor, string>;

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
      <p className="mt-1 break-words whitespace-pre-wrap">{message.body}</p>
      {/* Attachments of `message.attachments` belong here. */}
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
