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
    throw new Error("Resend ist nicht konfiguriert.");
  const [html, text] = await Promise.all([
    render(template),
    render(template, { plainText: true }),
  ]);
  const result = await new Resend(RESEND_API_KEY).emails.send(
    { from: EMAIL_FROM, to, subject, html, text },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (result.error)
    throw new Error(
      `Resend konnte die E-Mail nicht annehmen (${result.error.name}).`,
    );
}

const authTitles = {
  verify: "E-Mail-Adresse bestätigen",
  reset: "Passwort zurücksetzen",
  delete: "Kontolöschung bestätigen",
  change: "E-Mail-Änderung bestätigen",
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
  if (!origin) throw new Error("BETTER_AUTH_URL fehlt.");
  const renewUrl = new URL("/checkout/success", origin).toString();
  const links = await createSignedLinks(orderId, !renewed);
  const subject = renewed
    ? "Neue Download-Links für deine Bestellung"
    : "Bestellbestätigung und Downloads";
  await send(
    order.email,
    subject,
    createElement(OrderEmail, { orderId, links, renewed, renewUrl }),
    renewed ? undefined : `order-confirmation/${orderId}`,
  );
}
