// Pure rules for the chat of a custom order. Only types are imported, so the
// tests load this file directly and the browser uses the same code.
import type { CustomAuthor, CustomOrderStatus } from "@prisma/client";

/** A file of a message, without its storage key. */
export type ChatAttachment = {
  id: string;
  name: string;
  contentType: string;
  size: number;
};

export type ChatMessage = {
  id: string;
  author: CustomAuthor;
  body: string;
  /** ISO time. */
  at: string;
  /** Formatted on the server, so server and browser show the same text. */
  time: string;
  attachments: ChatAttachment[];
};

/**
 * Refund or dispute of the order: the chat stays readable. "ERASED": it went
 * with the account, and only the shop can still see the order.
 */
export type ChatLock = "REFUNDED" | "DISPUTED" | "ERASED" | null;

export type ChatView = {
  status: CustomOrderStatus;
  locked: ChatLock;
  messages: ChatMessage[];
};

/** Every message sets the marker of its author, so this is the other side's. */
export function isUnread(lastMessageAt: Date | null, readAt: Date | null) {
  return Boolean(lastMessageAt && (!readAt || lastMessageAt > readAt));
}

export const pollMs = 15_000;
const maxPollMs = 5 * 60_000;

/** The wait before the next poll, doubled for every failure in a row. */
export function pollDelay(failures: number) {
  return Math.min(pollMs * 2 ** failures, maxPollMs);
}

export type ShopAction = "done" | "reopen";

export const shopMoves = {
  done: {
    to: "DELIVERED",
    label: "Mark as done",
    audit: "custom_order.done",
  },
  reopen: { to: "IN_PROGRESS", label: "Reopen", audit: "custom_order.reopen" },
} as const;

/** The one status button of the admin for an order, or null. */
export function shopAction(
  status: CustomOrderStatus,
  locked: ChatLock,
): ShopAction | null {
  if (locked || status === "DRAFT") return null;
  return status === "DELIVERED" ? "reopen" : "done";
}
