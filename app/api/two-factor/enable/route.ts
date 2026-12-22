import encodeQR from "qr";
import { isAdmin } from "@/lib/admin";
import { getAuth, getSession } from "@/lib/auth";
import {
  auditTwoFactor,
  clearAttempts,
  fail,
  takeAttempt,
  twoFactorRoute,
} from "@/lib/two-factor";

export const runtime = "nodejs";

/**
 * Starts the setup of the authenticator app and returns the secret. Asks for
 * the password, so a stolen old session cannot enrol its own device.
 * Body: { password }
 */
export const POST = twoFactorRoute(async (request, body) => {
  const session = await getSession();
  if (!session) return fail("Sign in required.", 401);
  if (!isAdmin(session.user)) return fail("Not found.", 404);
  if (session.user.twoFactorEnabled) {
    return fail("Two-factor sign-in is already set up.", 409);
  }
  const password = body.password;
  if (typeof password !== "string" || !password || password.length > 128) {
    return fail("Enter your password.", 400);
  }

  const limit = `2fa-password:${session.user.id}`;
  if (!(await takeAttempt(limit))) {
    return fail("Too many attempts. Wait 15 minutes and try again.", 429);
  }
  const response = await getAuth().api.enableTwoFactor({
    body: { password, method: "totp" },
    headers: request.headers,
    asResponse: true,
  });
  if (!response.ok) return fail("Wrong password.", 400);
  await clearAttempts(limit);

  const { totpURI }: { totpURI: string } = await response.json();
  await auditTwoFactor(request, session.user, "setup-started");
  // Rendered here: the secret must not reach any other service.
  const svg = encodeQR(totpURI, "svg");
  return Response.json(
    {
      uri: totpURI,
      secret: new URL(totpURI).searchParams.get("secret"),
      qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    },
    { headers: { "cache-control": "no-store" } },
  );
});
