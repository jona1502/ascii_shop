// At most five codes per address and hour, however many clients ask.
import { randomInt } from "node:crypto";
import { request } from "@playwright/test";
import { baseURL } from "../env.ts";
import { codesFor } from "../support/auth";
import { createAdmin, db, newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";

/** Every call comes from an address of its own, like a spread-out sender. */
async function post(path: string, data: object) {
  const client = await request.newContext({
    baseURL,
    extraHTTPHeaders: {
      origin: baseURL,
      "cf-connecting-ip": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`,
    },
  });
  const response = await client.post(`/api/auth${path}`, { data });
  return { status: response.status(), body: await response.json() };
}

const send = (email: string) =>
  post("/email-otp/send-verification-otp", {
    email,
    type: "email-verification",
  });

const stored = async (email: string) =>
  (
    await db.verification.findMany({
      where: { identifier: `email-verification-otp-${email}` },
    })
  ).map(({ value }) => value);

test.fixme("sign-up and resend share five codes an hour", async () => {
  const person = newCustomer();
  await post("/sign-up/email", person);
  for (let sent = 1; sent < 5; sent++) {
    await expect
      .poll(async () => (await codesFor(person.email)).length)
      .toBe(sent);
    await send(person.email);
  }
  await expect.poll(async () => (await codesFor(person.email)).length).toBe(5);
  const last = await stored(person.email);
  const code = (await codesFor(person.email)).at(-1)!;

  // Over the limit the answers stay, also with other capitals.
  const over = await send(person.email.toUpperCase());
  expect(over).toEqual({ status: 200, body: { success: true } });
  expect((await post("/sign-up/email", person)).status).toBe(200);
  expect(await stored(person.email)).toEqual(last);

  const keys = await db.rateLimit.findMany({
    where: { key: { startsWith: "email-code:" } },
  });
  expect(keys.length).toBeGreaterThan(0);
  expect(JSON.stringify(keys)).not.toContain(person.email);

  // The last code still works, and nothing more was mailed.
  const answer = await post("/email-otp/verify-email", {
    email: person.email,
    otp: code,
    password: person.password,
  });
  expect(answer.status).toBe(200);
  expect(await codesFor(person.email)).toHaveLength(5);
});

test.fixme("unknown and confirmed addresses are limited alike", async () => {
  const confirmed = await createAdmin();
  const unknown = newCustomer();
  for (const { email } of [confirmed, unknown]) {
    for (let attempt = 0; attempt < 5; attempt++) await send(email);
    const last = await stored(email);
    expect(last).toHaveLength(1);
    expect(await send(email)).toEqual({ status: 200, body: { success: true } });
    expect(await stored(email)).toEqual(last);
    expect(await codesFor(email)).toEqual([]);
  }
});

test.fixme("a new hour allows new codes", async () => {
  const { email } = newCustomer();
  for (let attempt = 0; attempt < 5; attempt++) await send(email);
  const last = await stored(email);
  await db.rateLimit.updateMany({
    where: { key: { startsWith: "email-code:" } },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await send(email);
  expect(await stored(email)).not.toEqual(last);
});
