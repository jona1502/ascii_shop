// What the tests ask the stand-ins. Always filtered by the data of one test.
import { expect } from "@playwright/test";
import { controlURL, ports, r2 } from "../env.ts";

export type CheckoutRequest = {
  id: string;
  params: Record<string, string>;
  status: "open" | "complete" | "expired";
};
export type Mail = { subject: string; html: string; text: string };

async function get<T>(path: string): Promise<T> {
  const response = await fetch(controlURL + path);
  return (await response.json()) as T;
}

/** The Checkout Sessions of one account, oldest first. */
export async function checkoutRequestsOf(userId: string) {
  const all = await get<CheckoutRequest[]>("/sessions");
  return all.filter(({ params }) => params["metadata[user_id]"] === userId);
}

/** The Checkout Sessions requested for one scene. */
export async function checkoutRequests(scene: string) {
  const all = await get<CheckoutRequest[]>("/sessions");
  return all.filter(({ params }) =>
    params["metadata[item_0]"]?.startsWith(`["${scene}",`),
  );
}

type Discounts = {
  calls: number;
  coupons: {
    id: string;
    percent_off: number;
    duration: string;
    max_redemptions: number | null;
    redeem_by: number | null;
    metadata: Record<string, string>;
  }[];
  codes: {
    id: string;
    code: string;
    active: boolean;
    expires_at: number | null;
    max_redemptions: number | null;
    restrictions: { first_time_transaction: boolean };
    promotion: { coupon: string };
  }[];
};

export const stripeDiscounts = () => get<Discounts>("/discounts");

/** Lets coupon and promotion code requests fail; 0 ends it. */
export async function failDiscounts(status: number) {
  await fetch(`${controlURL}/discounts/failure?status=${status}`, {
    method: "PUT",
  });
}

export async function changeCoupon(id: string, changes: object) {
  await fetch(`${controlURL}/discounts/coupon?id=${id}`, {
    method: "PUT",
    body: JSON.stringify(changes),
  });
}

export async function setSessionStatus(id: string, status: string) {
  await fetch(`${controlURL}/sessions/status?id=${id}&status=${status}`, {
    method: "PUT",
  });
}

export async function changeCode(id: string, changes: object) {
  await fetch(`${controlURL}/discounts/code?id=${id}`, {
    method: "PUT",
    body: JSON.stringify(changes),
  });
}

export function mailsTo(email: string) {
  return get<Mail[]>(`/mails?to=${encodeURIComponent(email)}`);
}

/** Waits for the next mail; auth mails are sent after the response. */
export async function waitForMail(email: string, subject: string) {
  let found: Mail | undefined;
  await expect
    .poll(async () => {
      found = (await mailsTo(email)).find((mail) => mail.subject === subject);
      return Boolean(found);
    })
    .toBe(true);
  return found!;
}

export function linksIn(mail: Mail) {
  return Array.from(mail.html.matchAll(/href="([^"]+)"/g), ([, href]) =>
    href.replaceAll("&amp;", "&"),
  );
}

export async function storeObject(key: string, data: string, type: string) {
  await fetch(`${controlURL}/objects?key=${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: { "content-type": type },
    body: data,
  });
}

/** Reads a presigned storage address from the stand-in instead of R2. */
export async function readStorage(url: URL) {
  return fetch(`http://127.0.0.1:${ports.r2}${url.pathname}${url.search}`, {
    headers: { "x-e2e-host": url.hostname },
  });
}

export const storageHost = (url: URL) =>
  url.hostname === `${r2.bucket}.${r2.account}.r2.cloudflarestorage.com`;
