// Sessions over plain HTTP: who gets signed out, and what the audit log says.
import { randomInt, randomUUID } from "node:crypto";
import { request, type APIRequestContext } from "@playwright/test";
import { baseURL } from "../env.ts";
import { createAdmin, db } from "../support/database";
import { expect, test } from "../support/fixtures";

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
