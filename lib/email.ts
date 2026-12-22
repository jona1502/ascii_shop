import { createElement, type ReactElement } from "react";
import { render } from "react-email";
import { Resend } from "resend";
import { AuthEmail, OrderEmail } from "@/emails/templates";
import { prisma } from "./db";
import { createSignedLinks } from "./r2";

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
    render(template, { plainText: true }),
  ]);
  const result = await new Resend(RESEND_API_KEY).emails.send(
    { from: EMAIL_FROM, to, subject, html, text },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (result.error)
    throw new Error(`Resend did not accept the email (${result.error.name}).`);
}

const authTitles = {
  verify: "Confirm your email address",
  reset: "Reset your password",
  delete: "Confirm account deletion",
  change: "Confirm your email change",
} as const;

export async function sendAuthMail(
  email: string,
  url: string,
  kind: keyof typeof authTitles,
) {
  const title = authTitles[kind];
  await send(email, title, createElement(AuthEmail, { title, url }));
}

export async function sendOrderMail(orderId: string, renewed = false) {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { email: true },
  });
  const origin = process.env.BETTER_AUTH_URL;
  if (!origin) throw new Error("BETTER_AUTH_URL is missing.");
  const renewUrl = new URL("/checkout/success", origin).toString();
  const installUrl = new URL("/install", origin).toString();
  const links = await createSignedLinks(orderId, !renewed);
  const subject = renewed
    ? "New download links for your order"
    : "Order confirmation and downloads";
  await send(
    order.email,
    subject,
    createElement(OrderEmail, { orderId, links, renewed, renewUrl, installUrl }),
    renewed ? undefined : `order-confirmation/${orderId}`,
  );
}
