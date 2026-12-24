// Sessions over plain HTTP: who gets signed out, and what the audit log says.
import { randomInt, randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "@playwright/test";
import { baseURL } from "../env.ts";
import { createAdmin, db } from "../support/database";
import { expect, test } from "../support/fixtures";
import { linksIn, waitForMail } from "../support/standins";

type Person = { email: string; password: string };

/** A browser of its own: own cookies and own address for the sign-in limit. */
async function signedIn({ email, password }: Person) {
  const client = await request.newContext({
    baseURL,
    extraHTTPHeaders: {
      origin: baseURL,
      "cf-connecting-ip": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`,
    },
  });
  const response = await client.post("/api/auth/sign-in/email", {
    data: { email, password },
  });
  expect(response.status()).toBe(200);
  return client;
}

const endOthers = (client: APIRequestContext) =>
  client.post("/api/admin/sessions/end-others", { data: {} });

const sessionsOf = (email: string) =>
  db.session.findMany({ where: { user: { email } } });

test("ending all others logs only the sessions that were live", async () => {
  const admin = await createAdmin();
  const current = await signedIn(admin);
  await signedIn(admin);
  const { id: userId } = await db.user.findUniqueOrThrow({
    where: { email: admin.email },
  });
  await db.session.createMany({
    data: Array.from({ length: 4 }, () => ({
      id: randomUUID(),
      token: randomUUID(),
      userId,
      expiresAt: new Date(Date.now() - 1000),
    })),
  });

  const response = await endOthers(current);
  expect(await response.json()).toEqual({ ok: true, ended: 1 });
  const entry = await db.auditLog.findFirstOrThrow({
    where: { actorId: userId, action: "admin.end_other_sessions" },
  });
  expect(entry.after).toEqual({ sessionsRevoked: 1 });
  expect(await sessionsOf(admin.email)).toHaveLength(1);
});

test("two sessions ending each other leave one signed in", async () => {
  const admin = await createAdmin();
  for (let round = 0; round < 3; round++) {
    await db.session.deleteMany({ where: { user: { email: admin.email } } });
    const clients = [await signedIn(admin), await signedIn(admin)];
    const responses = await Promise.all(clients.map(endOthers));
    expect(responses.map((response) => response.status()).sort()).toEqual([
      200, 401,
    ]);
    expect(await sessionsOf(admin.email)).toHaveLength(1);
  }
});

test("two sessions ending each other one by one leave one signed in", async () => {
  const admin = await createAdmin();
  for (let round = 0; round < 3; round++) {
    await db.session.deleteMany({ where: { user: { email: admin.email } } });
    const clients = [await signedIn(admin), await signedIn(admin)];
    const ids = await Promise.all(
      clients.map(async (client) => {
        const response = await client.get("/api/auth/get-session");
        return (await response.json()).session.id as string;
      }),
    );
    const responses = await Promise.all(
      clients.map((client, i) =>
        client.post(`/api/admin/sessions/${ids[1 - i]}/end`, { data: {} }),
      ),
    );
    expect(responses.map((response) => response.status()).sort()).toEqual([
      200, 401,
    ]);
    expect(await sessionsOf(admin.email)).toHaveLength(1);
  }
});

test("the session endpoints of the auth library are off", async () => {
  const admin = await createAdmin();
  const client = await signedIn(admin);
  expect((await client.get("/api/auth/list-sessions")).status()).toBe(404);
  for (const path of ["revoke-session", "revoke-sessions", "revoke-other-sessions"]) {
    const response = await client.post(`/api/auth/${path}`, { data: {} });
    expect(response.status(), path).toBe(404);
  }
  expect(await sessionsOf(admin.email)).toHaveLength(1);
});

/** A confirmed account without the admin role. */
async function createCustomer() {
  const person = await createAdmin();
  await db.user.update({
    where: { email: person.email },
    data: { role: "user" },
  });
  return person;
}

const session = async (client: APIRequestContext) =>
  (await client.get("/api/auth/get-session")).json();

/** The first link of the next mail with this subject. */
async function mailedLink(email: string, subject: string) {
  const [link] = linksIn(await waitForMail(email, subject));
  return link;
}

test("changing the password signs out other devices, signing out works", async () => {
  const person = await createCustomer();
  const [here, there] = [await signedIn(person), await signedIn(person)];
  const response = await here.post("/api/auth/change-password", {
    data: {
      currentPassword: person.password,
      newPassword: `${person.password}-new`,
      revokeOtherSessions: true,
    },
  });
  expect(response.status()).toBe(200);
  expect(await session(there)).toBeNull();
  expect(await session(here)).not.toBeNull();
  expect((await here.post("/api/auth/sign-out", { data: {} })).status()).toBe(200);
  expect(await sessionsOf(person.email)).toHaveLength(0);
});

test("resetting the password signs out every device", async () => {
  const person = await createCustomer();
  const client = await signedIn(person);
  const requested = await client.post("/api/auth/request-password-reset", {
    data: { email: person.email, redirectTo: "/forgot-password" },
  });
  expect(requested.status()).toBe(200);
  const link = new URL(await mailedLink(person.email, "Reset your password for ASCII Shop"));
  const password = `${person.password}-reset`;
  const reset = await client.post("/api/auth/reset-password", {
    data: { newPassword: password, token: link.pathname.split("/").at(-1) },
  });
  expect(reset.status()).toBe(200);
  expect(await sessionsOf(person.email)).toHaveLength(0);
  await signedIn({ email: person.email, password });
});

test("the email address can still be changed", async () => {
  const person = await createCustomer();
  const client = await signedIn(person);
  const newEmail = `new-${person.email}`;
  const requested = await client.post("/api/auth/change-email", {
    data: { newEmail, callbackURL: "/account/settings" },
  });
  expect(requested.status()).toBe(200);
  await client.get(await mailedLink(person.email, "Confirm your email change for ASCII Shop"));
  await client.get(await mailedLink(newEmail, "Confirm your new email address for ASCII Shop"));
  expect((await session(client)).user.email).toBe(newEmail);
});
