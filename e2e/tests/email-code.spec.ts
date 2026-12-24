// Confirming an email address with the code from the mail.
import { createHmac, randomInt } from "node:crypto";
import { request, type Page } from "@playwright/test";
import { appEnv, baseURL } from "../env.ts";
import {
  codeFor,
  codeHeading,
  codesFor,
  confirmByCode,
  enterCode,
  signUp,
} from "../support/auth";
import { createAdmin, db, newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";
import { linksIn, mailsTo } from "../support/standins";

type Person = { name: string; email: string; password: string };

/** A link token as Better Auth signs it. */
function signedToken(payload: object) {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const data = `${encode({ alg: "HS256" })}.${encode({ ...payload, iat: now, exp: now + 3600 })}`;
  const signature = createHmac("sha256", appEnv.BETTER_AUTH_SECRET)
    .update(data)
    .digest("base64url");
  return `${data}.${signature}`;
}

const wrong = (code: string) => (code === "000000" ? "000001" : "000000");

const alert = (page: Page, text: string) =>
  page.getByRole("main").getByRole("alert").filter({ hasText: text });

const userOf = (email: string) =>
  db.user.findUniqueOrThrow({ where: { email } });

/** A client of its own, so that it has its own rate limit. */
const client = () =>
  request.newContext({
    baseURL,
    extraHTTPHeaders: {
      origin: baseURL,
      "cf-connecting-ip": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`,
    },
  });

async function post(path: string, data: object) {
  const response = await (await client()).post(`/api/auth${path}`, { data });
  return {
    status: response.status(),
    body: await response.json().catch(() => null),
    cookie: response.headers()["set-cookie"] ?? "",
  };
}

const verify = (person: Person, otp: string) =>
  post("/email-otp/verify-email", {
    email: person.email,
    otp,
    password: person.password,
  });

async function signInStatus({ email }: Person, password: string) {
  return (await post("/sign-in/email", { email, password })).status;
}

test("the right code confirms, signs in and follows next", async ({ page }) => {
  const person = newCustomer();
  await signUp(page, person);
  await expect(codeHeading(page)).toBeFocused();
  await expect(page.getByRole("main")).toContainText(person.email);
  const code = await codeFor(person.email);

  const [mail] = await mailsTo(person.email);
  expect(mail.subject).not.toContain(code);
  expect(mail.html).toContain(code);
  expect(mail.text).toContain("10 minutes");
  expect(linksIn(mail)).toEqual([]);
  expect((await userOf(person.email)).emailVerified).toBe(false);
  const [stored] = await db.verification.findMany({
    where: { identifier: `email-verification-otp-${person.email}` },
  });
  expect(stored.value).not.toContain(code);
  const minutes = (stored.expiresAt.getTime() - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(9);
  expect(minutes).toBeLessThanOrEqual(10);
  const logged = await db.emailLog.findMany({ where: { to: person.email } });
  expect(JSON.stringify(logged)).not.toContain(code);

  // Pasted as some mail programs copy it.
  const field = page.getByLabel(labels.code);
  await expect(field).toHaveAttribute("inputmode", "numeric");
  await expect(field).toHaveAttribute("autocomplete", "one-time-code");
  await field.fill(` ${code.slice(0, 3)} ${code.slice(3)} `);
  await expect(field).toHaveValue(code);
  await page
    .getByRole("button", { name: labels.confirmCode, exact: true })
    .click();
  await page.waitForURL((url) => url.pathname !== "/sign-up");
  expect(page.url()).not.toContain(code);
  expect((await userOf(person.email)).emailVerified).toBe(true);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account$/);
});

test("signing in unconfirmed leads to the code step", async ({ page }) => {
  const person = newCustomer();
  await signUp(page, person);
  await codeFor(person.email);

  await page.goto("/sign-in?next=/account/settings");
  const form = page.getByRole("main");
  await form.getByLabel(labels.email).fill(person.email);
  await form
    .getByLabel(labels.password, { exact: true })
    .fill(person.password);
  await form.getByRole("button", { name: labels.signIn }).click();
  await expect(codeHeading(page)).toBeFocused();

  await enterCode(page, await codeFor(person.email, 2));
  await page.waitForURL((url) => url.pathname === "/account/settings");
});

test("wrong code, cooldown, resend and another address", async ({ page }) => {
  await page.clock.install();
  const person = newCustomer();
  await signUp(page, person);
  const first = await codeFor(person.email);

  await enterCode(page, wrong(first));
  await expect(alert(page, labels.wrongCode)).toBeVisible();
  await expect(page.getByLabel(labels.code)).toHaveAttribute(
    "aria-invalid",
    "true",
  );

  const resend = page.getByRole("button", { name: labels.resendCode });
  await expect(resend).toHaveAttribute("aria-disabled", "true");
  await expect(resend).toContainText("(");
  await page.clock.runFor(31_000);
  await expect(resend).not.toHaveAttribute("aria-disabled");
  await resend.click();
  await expect(
    page.getByRole("status").filter({ hasText: "new code" }),
  ).toBeVisible();
  const second = await codeFor(person.email, 2);
  expect(second).not.toBe(first);

  await page.getByRole("button", { name: labels.otherAddress }).click();
  const form = page.getByRole("main");
  await expect(form.getByLabel(labels.email)).toBeFocused();
  await expect(form.getByLabel(labels.email)).toHaveValue(person.email);
  await expect(form.getByLabel(labels.name)).toHaveValue(person.name);
  await expect(form.getByLabel(labels.password, { exact: true })).toHaveValue(
    "",
  );
});

test("an expired and a used up code say so", async ({ page }) => {
  const person = newCustomer();
  await signUp(page, person);
  const code = await codeFor(person.email);
  for (let attempt = 0; attempt < 5; attempt++)
    expect((await verify(person, wrong(code))).body.code).toBe("INVALID_OTP");
  // The right code no longer works.
  await enterCode(page, code);
  await expect(alert(page, labels.codeUsedUp)).toBeVisible();

  const other = newCustomer();
  await signUp(page, other);
  const late = await codeFor(other.email);
  await db.verification.updateMany({
    where: { identifier: `email-verification-otp-${other.email}` },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await enterCode(page, late);
  await expect(alert(page, labels.expiredCode)).toBeVisible();
});

test("a taken address looks like a new one and gets no session", async ({
  page,
}) => {
  const taken = await createAdmin();
  await signUp(page, { ...taken, password: "another-password-1" });
  await enterCode(page, "000000");
  await expect(alert(page, labels.wrongCode)).toBeVisible();
  expect(await mailsTo(taken.email)).toEqual([]);

  // Even the right code does not sign in to a confirmed account.
  const code = "424242";
  await db.verification.updateMany({
    where: { identifier: `email-verification-otp-${taken.email}` },
    data: {
      value: `${createHmac("sha256", appEnv.BETTER_AUTH_SECRET).update(code).digest("base64url")}:0`,
    },
  });
  const answer = await verify(taken, code);
  expect(answer.status).toBe(400);
  expect(answer.cookie).not.toContain("session_token");
  expect(await signInStatus(taken, taken.password)).toBe(200);
});

test("unknown and known addresses answer alike", async () => {
  const known = await createAdmin();
  const unknown = newCustomer();
  const answers = [];
  for (const person of [known, unknown]) {
    const sent = await post("/email-otp/send-verification-otp", {
      email: person.email,
      type: "email-verification",
    });
    const attempts = [];
    for (let attempt = 0; attempt < 7; attempt++) {
      const { status, body } = await verify(person, "000000");
      attempts.push([status, body.code]);
    }
    answers.push([sent.status, sent.body, attempts]);
  }
  expect(answers[0]).toEqual(answers[1]);
  expect(await mailsTo(unknown.email)).toEqual([]);
});

test("the person confirming decides the password", async ({ page }) => {
  // Someone signs up with a stranger's address first.
  const owner = newCustomer();
  const other = "chosen-by-a-stranger-1";
  await signUp(page, { ...owner, password: other });
  await codeFor(owner.email);

  await signUp(page, owner);
  await confirmByCode(page, owner);
  expect(await signInStatus(owner, owner.password)).toBe(200);
  expect(await signInStatus(owner, other)).toBe(401);
});

test("a banned account is not signed in by its code", async ({ page }) => {
  const person = newCustomer();
  await signUp(page, person);
  const code = await codeFor(person.email);
  await db.user.update({
    where: { email: person.email },
    data: { banned: true },
  });
  const answer = await verify(person, code);
  expect(answer.status).toBe(403);
  expect(answer.cookie).not.toContain("session_token");
});

test("unused code endpoints are closed and attempts are limited", async () => {
  for (const path of [
    "/sign-in/email-otp",
    "/email-otp/check-verification-otp",
    "/email-otp/request-password-reset",
    "/forget-password/email-otp",
    "/email-otp/reset-password",
    "/email-otp/request-email-change",
    "/email-otp/change-email",
    "/send-verification-email",
  ])
    expect((await post(path, {})).status, path).toBe(404);
  for (const type of ["sign-in", "forget-password"]) {
    const email = newCustomer().email;
    const answer = await post("/email-otp/send-verification-otp", {
      email,
      type,
    });
    expect(answer.status, type).toBe(400);
    expect(await codesFor(email)).toEqual([]);
  }

  for (const [path, data] of [
    ["/email-otp/verify-email", { email: "a@example.test", otp: "000000", password: "invented-1234" }],
    ["/email-otp/send-verification-otp", { email: "a@example.test", type: "email-verification" }],
  ] as const) {
    const one = await client();
    const statuses = [];
    for (let attempt = 0; attempt < 4; attempt++)
      statuses.push((await one.post(`/api/auth${path}`, { data })).status());
    expect(statuses.at(-1), path).toBe(429);
    expect(statuses.slice(0, 3), path).not.toContain(429);
  }
});

test("a confirmation link sent before still works", async ({ page }) => {
  const person = await createAdmin();
  await db.user.update({
    where: { email: person.email },
    data: { emailVerified: false, role: "user" },
  });
  const token = signedToken({ email: person.email });
  await page.goto(
    `/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent("/sign-in?verified=1")}`,
  );
  await expect(
    page.getByText("Your email address has been confirmed."),
  ).toBeVisible();
  expect((await userOf(person.email)).emailVerified).toBe(true);
});
