"use server";

import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { approvePreview, sendMessage } from "@/lib/custom-chat";
import { isSameOrigin } from "@/lib/origin";

export type SendState = {
  /** The text to keep in the field, empty once it was sent. */
  body: string;
  error?: string;
  sent: number;
};

export type ApproveState = { error?: string; approved: boolean };

/** The account that may write, or null. */
async function writer() {
  const session = await getSession();
  if (!session?.user.emailVerified) return null;
  const shopUrl = process.env.BETTER_AUTH_URL;
  // Next.js compares Origin and Host; this is the check of the API routes.
  const origin = (await headers()).get("origin");
  if (shopUrl && !isSameOrigin(origin, shopUrl, shopUrl)) return null;
  return session.user.id;
}

const signedOut = "Please reload the page and sign in again.";

/**
 * A server action, so that the form works without JavaScript. The order comes
 * as a form field: with a bound argument the answer to a plain post never ends.
 */
export async function send(
  state: SendState,
  data: FormData,
): Promise<SendState> {
  const raw = data.get("body");
  const body = typeof raw === "string" ? raw.slice(0, 5000) : "";
  const userId = await writer();
  if (!userId) return { ...state, body, error: signedOut };
  try {
    const result = await sendMessage({
      customOrderId: String(data.get("id")),
      author: "CUSTOMER",
      userId,
      body,
    });
    return result.ok
      ? { body: "", sent: state.sent + 1 }
      : { ...state, body, error: result.error };
  } catch (error) {
    console.error("[custom] message failed", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return { ...state, body, error: "Your message was not sent. Try again." };
  }
}

export async function approve(
  _state: ApproveState,
  data: FormData,
): Promise<ApproveState> {
  const userId = await writer();
  if (!userId) return { approved: false, error: signedOut };
  const approved = await approvePreview(String(data.get("id")), userId);
  return approved
    ? { approved }
    : {
        approved,
        error: "This preview can no longer be approved. Reload the page.",
      };
}
