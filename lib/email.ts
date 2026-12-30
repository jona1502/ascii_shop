import { createHash } from "node:crypto";
import { createElement, type ReactElement } from "react";
import { render } from "react-email";
import { Resend } from "resend";
import {
  AuthEmail,
  CodeEmail,
  CustomNewsEmail,
  CustomOrderEmail,
  NewOrderEmail,
  OperatorEmail,
  OrderEmail,
  textOptions,
  WithdrawalEmail,
} from "@/emails/templates";
import { legalTexts } from "@/content/legal";
import { authMails } from "./auth-mail-texts";
import type { CustomMail } from "./custom-chat";
import { customAccountPath } from "./custom-order-rules";
import { prisma } from "./db";
import {
  type AuthMailKind,
  type MailKind,
  mailLogError,
  orderMailKind,
} from "./email-log-rules";
import { mailTexts } from "./legal-rules";
import { notifyOperator } from "./notify";
import type { OperatorMail, SaleMail } from "./notify-rules";
import { createSignedLinks } from "./r2";
import { sellerDetails, sellerTaxNote } from "./seller";
import { getSettings } from "./settings";
import { supportEmail } from "./support";
import type { SignedLink } from "./types";

async function send(
  to: string,
  subject: string,
  template: ReactElement,
  idempotencyKey?: string,
) {
  const { RESEND_API_KEY, EMAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM)
    throw new Error("Resend is not configured.");
  const [html, text] = await Promise.all([
    render(template),
    render(template, { plainText: true, htmlToTextOptions: textOptions }),
  ]);
  const result = await new Resend(RESEND_API_KEY).emails.send(
    { from: EMAIL_FROM, to, subject, html, text },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (result.error)
    throw new Error(`Resend did not accept the email (${result.error.name}).`);
  return result.data?.id;
}

type MailEntry = {
  kind: MailKind;
  to: string;
  orderId?: string;
  userId?: string;
};

// Always the global client: a row must survive the rollback of a caller's
// transaction. A log that cannot be written never fails the mail.
async function writeMailLog(
  entry: MailEntry & {
    status: "sent" | "failed";
    providerId?: string;
    error?: string;
  },
) {
  try {
    await prisma.emailLog.create({ data: entry });
  } catch (error) {
    console.error("Mail log could not be written", {
      kind: entry.kind,
      status: entry.status,
      error: mailLogError(error),
    });
  }
}

/** Runs everything needed for one mail and logs how it ended. */
async function logged(
  entry: MailEntry,
  deliver: () => Promise<string | undefined>,
) {
  let providerId: string | undefined;
  try {
    providerId = await deliver();
  } catch (error) {
    await writeMailLog({
      ...entry,
      status: "failed",
      error: mailLogError(error),
    });
    // Withdrawals have an alert of their own, see lib/withdrawal.ts.
    if (entry.orderId && entry.kind !== "withdrawal")
      notifyOperator("order-mail", { orderId: entry.orderId });
    throw error;
  }
  await writeMailLog({ ...entry, status: "sent", providerId });
}

/** Not written to the mail log, which holds the mails to customers. */
export async function sendOperatorMail(
  to: string,
  mail: OperatorMail | SaleMail,
) {
  await send(
    to,
    mail.subject,
    "sale" in mail
      ? createElement(NewOrderEmail, {
          preview: mail.preview,
          sale: mail.sale,
          url: mail.url,
        })
      : createElement(OperatorEmail, {
          title: mail.subject,
          lines: mail.lines,
          url: mail.url,
        }),
  );
}

export async function sendAuthMail(
  email: string,
  url: string,
  kind: AuthMailKind,
  userId?: string,
) {
  const { title, subject, preview } = authMails[kind];
  await logged({ kind, to: email, userId }, () =>
    send(email, subject, createElement(AuthEmail, { title, preview, url })),
  );
}

/** A link to the chat of a custom order, never any text of it. */
export async function sendCustomMail(mail: CustomMail) {
  const { customOrderId, orderId, userId, to } = mail;
  const entry = {
    kind: "custom_message" as const,
    to,
    userId,
    orderId: orderId ?? undefined,
  };
  await logged(entry, () => {
    const origin = process.env.BETTER_AUTH_URL;
    if (!origin) throw new Error("BETTER_AUTH_URL is missing.");
    const url = new URL(customAccountPath(customOrderId), origin).toString();
    return send(
      to,
      "News about your custom wallpaper",
      createElement(CustomNewsEmail, { url }),
    );
  });
}

/** The code that confirms an address. It is neither logged nor in the subject. */
export async function sendCodeMail(
  email: string,
  code: string,
  userId: string,
) {
  const { title, subject, preview } = authMails.code;
  await logged({ kind: "verify", to: email, userId }, () =>
    send(email, subject, createElement(CodeEmail, { title, preview, code })),
  );
}

const mailKey = (value: string) =>
  createHash("sha256").update(value).digest("base64url");

/**
 * The same for a retry of one mail. A corrected address or new links make it
 * another mail, which Resend would refuse under the key of the first.
 */
function confirmationKey(orderId: string, to: string, links: SignedLink[]) {
  const content = JSON.stringify([to, links.map(({ url }) => url)]);
  const hash = createHash("sha256").update(content).digest("base64url");
  return `order-confirmation/${orderId}/${hash}`;
}

export async function sendOrderMail(orderId: string, renewed = false) {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      email: true,
      userId: true,
      createdAt: true,
      consentAt: true,
      consentText: true,
      currency: true,
      total: true,
      refundedAmount: true,
      discount: true,
      codeDiscount: true,
      discountCode: true,
      discountPercent: true,
      items: {
        select: { scene: true, name: true, price: true },
        orderBy: { id: "asc" },
      },
    },
  });
  const entry = {
    kind: orderMailKind(renewed),
    to: order.email,
    orderId,
    userId: order.userId ?? undefined,
  };
  await logged(entry, async () => {
    const origin = process.env.BETTER_AUTH_URL;
    if (!origin) throw new Error("BETTER_AUTH_URL is missing.");
    const renewUrl = new URL("/help#new-links", origin).toString();
    const installUrl = new URL("/install", origin).toString();
    const { withdrawalFunction } = await getSettings();
    const links = await createSignedLinks(orderId, !renewed);
    // An admin may have corrected the address since it was read, and these
    // links must not reach the old one.
    const current = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { email: true },
    });
    if (current.email !== order.email)
      throw new Error("The email address of the order has changed.");
    const subject = renewed
      ? "New download links for your order"
      : "Order confirmation and downloads";
    return send(
      order.email,
      subject,
      createElement(OrderEmail, {
        order,
        links,
        renewed,
        renewUrl,
        installUrl,
        supportEmail: supportEmail(process.env.SUPPORT_EMAIL),
        seller: sellerDetails(process.env),
        taxNote: sellerTaxNote(process.env),
        // A later mail must not pass off newer texts as those of the purchase.
        legal: renewed ? [] : mailTexts(process.env, legalTexts, withdrawalFunction),
      }),
      renewed ? undefined : confirmationKey(orderId, order.email, links),
    );
  });
}

/**
 * The confirmation of a custom order that is not delivered yet: no download
 * links and nothing of the brief. `again` for an explicit resend, which must
 * not fall under the idempotency key of the first mail.
 */
export async function sendCustomOrderMail(orderId: string, again = false) {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      email: true,
      userId: true,
      createdAt: true,
      consentAt: true,
      consentText: true,
      currency: true,
      total: true,
      customOrder: { select: { id: true } },
    },
  });
  const entry = {
    kind: "custom_order" as const,
    to: order.email,
    orderId,
    userId: order.userId ?? undefined,
  };
  await logged(entry, async () => {
    const origin = process.env.BETTER_AUTH_URL;
    if (!origin) throw new Error("BETTER_AUTH_URL is missing.");
    // Without a draft there is no chat, only the order in the account.
    const path = order.customOrder
      ? customAccountPath(order.customOrder.id)
      : "/account/orders";
    const url = new URL(path, origin).toString();
    const { withdrawalFunction } = await getSettings();
    return send(
      order.email,
      "Order confirmation",
      createElement(CustomOrderEmail, {
        order,
        url,
        chat: Boolean(order.customOrder),
        supportEmail: supportEmail(process.env.SUPPORT_EMAIL),
        seller: sellerDetails(process.env),
        taxNote: sellerTaxNote(process.env),
        legal: again
          ? []
          : mailTexts(process.env, legalTexts, withdrawalFunction),
      }),
      again ? undefined : `custom-confirmation/${orderId}/${mailKey(order.email)}`,
    );
  });
}

/**
 * The confirmation of receipt of a withdrawal declaration, to the address the
 * sender named. Holds only what the sender typed, never data of an order.
 */
export async function sendWithdrawalMail(
  withdrawal: {
    id: string;
    createdAt: Date;
    name: string;
    email: string;
    orderNumber: string;
    items: string;
  },
  orderId?: string,
) {
  const entry = { kind: "withdrawal" as const, to: withdrawal.email, orderId };
  await logged(entry, () =>
    send(
      withdrawal.email,
      "We received your withdrawal declaration",
      createElement(WithdrawalEmail, {
        withdrawal,
        supportEmail: supportEmail(process.env.SUPPORT_EMAIL),
      }),
      // A retry within a day does not mail twice.
      `withdrawal/${withdrawal.id}`,
    ),
  );
}
