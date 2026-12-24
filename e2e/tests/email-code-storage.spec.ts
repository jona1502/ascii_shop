// A leaked database must not give away codes that are still valid.
import { createHmac } from "node:crypto";
import { appEnv } from "../env.ts";
import { codeFor, signUp } from "../support/auth";
import { db, newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";

test.fixme("the code is stored as an HMAC with the secret", async ({ page }) => {
  const person = newCustomer();
  await signUp(page, person);
  const code = await codeFor(person.email);
  const { value } = await db.verification.findFirstOrThrow({
    where: { identifier: `email-verification-otp-${person.email}` },
  });
  const hmac = createHmac("sha256", appEnv.BETTER_AUTH_SECRET)
    .update(code)
    .digest("base64url");
  expect(value).toBe(`${hmac}:0`);
});
