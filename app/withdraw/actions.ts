"use server";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { clientIp } from "@/lib/admin-request";
import { isSameOrigin } from "@/lib/origin";
import { readSettings } from "@/lib/settings";
import { followUpDeclaration, storeDeclaration } from "@/lib/withdrawal";
import {
  checkDeclaration,
  readValues,
  receiptTime,
  type Errors,
  type Values,
} from "@/lib/withdrawal-rules";

export type WithdrawState =
  | { step: "form"; values: Values; errors: Errors }
  | { step: "confirm"; values: Values; problem?: "limit" | "failed" }
  | { step: "done"; values: Values; receivedAt: string };

/**
 * Both steps of the form. A server action, so that it works without
 * JavaScript. Only the second button ("confirm") stores anything.
 */
export async function withdraw(
  _state: WithdrawState,
  data: FormData,
): Promise<WithdrawState> {
  const settings = await readSettings();
  // Switched off, this endpoint does not exist. Unreadable is not "off": the
  // sender must not take a 404 for an answer.
  if (settings && !settings.withdrawalFunction) notFound();

  const values = readValues((field) => data.get(field));
  const errors = checkDeclaration(values);
  const intent = data.get("intent");
  if (intent === "edit" || Object.keys(errors).length)
    return { step: "form", values, errors: intent === "edit" ? {} : errors };
  if (intent !== "confirm") return { step: "confirm", values };
  if (!settings) return { step: "confirm", values, problem: "failed" };

  try {
    const request = await headers();
    const shopUrl = process.env.BETTER_AUTH_URL;
    // Next.js compares Origin and Host; this is the check of the API routes.
    if (shopUrl && !isSameOrigin(request.get("origin"), shopUrl, shopUrl))
      return { step: "confirm", values, problem: "failed" };
    const stored = await storeDeclaration(values, clientIp(request));
    if (!stored) return { step: "confirm", values, problem: "limit" };
    const { withdrawal, repeat } = stored;
    // A repeat was already followed up.
    if (!repeat)
      after(() =>
        followUpDeclaration(withdrawal).catch((error) => {
          console.error("[withdrawal] follow-up failed", {
            id: withdrawal.id,
            error: error instanceof Error ? error.name : "Unknown error",
          });
        }),
      );
    return {
      step: "done",
      values,
      receivedAt: receiptTime(withdrawal.createdAt),
    };
  } catch (error) {
    // Only the error type: messages of database errors can quote the data.
    console.error("[withdrawal] not stored", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return { step: "confirm", values, problem: "failed" };
  }
}
