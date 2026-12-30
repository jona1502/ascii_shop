// Server only: mails to the operator. Nothing here throws into the caller or
// delays a response.
import { after } from "next/server";
import { customOrderIdOf } from "./custom-order-rules";
import { prisma } from "./db";
import {
  alertKey,
  alertMail,
  alertWindowMs,
  newOrderMail,
  operatorAddress,
  type AlertDetail,
  type AlertKind,
  type OperatorMail,
  type SaleMail,
} from "./notify-rules";
import { loadSettings } from "./settings";

const RETRY_AFTER_FAILURE_MS = 5 * 60 * 1000;
const NEW_ORDER_PREFIX = "notify:order:";
const NEW_ORDER_AGE_MS = 24 * 60 * 60 * 1000;

function later(task: () => Promise<void>) {
  const safe = () =>
    task().catch((error) => {
      console.error("[notify] operator mail failed", {
        error: error instanceof Error ? error.message : "Unknown error",
      });
    });
  try {
    after(safe);
  } catch {
    // Outside of a request there is no response to wait for.
    void safe();
  }
}

/** True if this key was not used within its window. Atomic across requests. */
async function claim(key: string, windowMs: number) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowMs);
  const rows = await prisma.$queryRaw<unknown[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET "expiresAt" = ${expiresAt}
    WHERE "RateLimit"."expiresAt" <= ${now}
    RETURNING "count"`;
  return rows.length > 0;
}

async function deliver(
  key: string,
  windowMs: number,
  mail: OperatorMail | SaleMail,
) {
  const to = operatorAddress(process.env);
  if (!to) {
    console.warn("[notify] no OPERATOR_EMAIL or ADMIN_EMAIL, mail dropped");
    return;
  }
  if (!(await claim(key, windowMs))) return;
  try {
    // Loaded late: email.ts reports its own failures through this module.
    const { sendOperatorMail } = await import("./email");
    await sendOperatorMail(to, mail);
  } catch (error) {
    // Free the slot early, so that a short outage does not swallow the warning.
    await prisma.rateLimit.update({
      where: { key },
      data: { expiresAt: new Date(Date.now() + RETRY_AFTER_FAILURE_MS) },
    });
    throw error;
  }
}

export function notifyOperator(kind: AlertKind, detail: AlertDetail) {
  later(() =>
    deliver(
      alertKey(kind, detail),
      alertWindowMs[kind],
      alertMail(kind, detail, process.env.BETTER_AUTH_URL),
    ),
  );
}

/**
 * One mail per new order, if switched on in the admin. Safe to call again when
 * Stripe repeats an event.
 */
export function notifyNewOrder(orderId: string) {
  later(async () => {
    const { newOrderMail: wanted } = await loadSettings();
    const recent = new Date(Date.now() - NEW_ORDER_AGE_MS);
    const order = await prisma.order.findFirst({
      where: { id: orderId, status: "PAID", createdAt: { gte: recent } },
      // Nothing about the customer: the mail names the sale only.
      select: {
        id: true,
        stripeSessionId: true,
        createdAt: true,
        currency: true,
        total: true,
        discount: true,
        codeDiscount: true,
        discountCode: true,
        discountPercent: true,
        items: {
          select: { scene: true, name: true, package: true, price: true },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!order) return;
    // A custom order is work to do, so it is mailed with the setting off too.
    if (!wanted && !order.items.some(({ scene }) => customOrderIdOf(scene)))
      return;
    await prisma.rateLimit.deleteMany({
      where: {
        key: { startsWith: NEW_ORDER_PREFIX },
        expiresAt: { lte: new Date() },
      },
    });
    await deliver(
      NEW_ORDER_PREFIX + orderId,
      2 * NEW_ORDER_AGE_MS,
      newOrderMail(order, process.env.BETTER_AUTH_URL),
    );
  });
}
