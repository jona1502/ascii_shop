import { createHmac } from "node:crypto";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { emailOTP } from "better-auth/plugins";
import { prisma } from "./db";
import { sendCodeMail } from "./email";
import { codeRules } from "./email-code-rules";
import { consume } from "./rate-limit";

const sendPath = "/email-otp/send-verification-otp";
const verifyPath = "/email-otp/verify-email";

/**
 * A code is only mailed to an address that still has to be confirmed. A
 * confirmed account therefore never gets one, and the answer stays the same.
 */
async function mailCode(email: string, code: string, type: string) {
  if (type !== "email-verification") return;
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { id: true, emailVerified: true },
  });
  if (!user || user.emailVerified) return;
  await sendCodeMail(email, code, user.id);
}

/** Addresses and codes are only kept as an HMAC with the secret. */
const hmac = (value: string) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
    .update(value)
    .digest("base64url");

/**
 * False once an address had its codes for this hour. Counted for every address,
 * whether there is an account or not, so that the answers stay the same.
 */
const mayCreateCode = (email: string) =>
  consume(
    `email-code:${hmac(email.toLowerCase())}`,
    codeRules.perAddress,
  );

/**
 * The plugin also verifies the address of a confirmed account, which would be a
 * sign-in by code. Answered like a wrong code.
 */
export async function refuseConfirmed(user: { emailVerified: boolean }) {
  if (user.emailVerified)
    throw new APIError("BAD_REQUEST", {
      code: "INVALID_OTP",
      message: "Invalid OTP",
    });
}

/** Better Auth's own code plugin and the rules of the shop around it. */
export function emailCodePlugins() {
  const otp = emailOTP({
    otpLength: codeRules.length,
    expiresIn: codeRules.expiresInSeconds,
    allowedAttempts: codeRules.attempts,
    // Six digits are guessed in a moment from a plain hash. With the secret a
    // copy of the database alone gives nothing away.
    storeOTP: { hash: async (code: string) => hmac(code) },
    sendVerificationOTP: ({ email, otp: code, type }) =>
      mailCode(email, code, type),
  });

  const rules = {
    id: "confirm-by-code",
    hooks: {
      before: [
        {
          matcher: ({ path }: { path?: string }) => path === sendPath,
          handler: createAuthMiddleware(async (ctx) => {
            const { email, type } = ctx.body ?? {};
            // The plugin would also mail codes to sign in or reset with.
            if (type !== "email-verification")
              throw new APIError("BAD_REQUEST", { message: "Invalid OTP type" });
            if (typeof email !== "string" || !email.includes("@")) return;
            // No new code and no mail; the last one stays valid.
            if (!(await mayCreateCode(email)))
              return ctx.json({ success: true });
            if (await ctx.context.internalAdapter.findUserByEmail(email)) return;
            // The plugin drops the code of an unknown address. Wrong tries
            // would then be counted for known addresses only, which tells
            // them apart. So an unknown one gets a code too, never mailed.
            await otp.endpoints.createVerificationOTP({
              body: { email, type },
              context: ctx.context,
            });
            return ctx.json({ success: true });
          }),
        },
        {
          matcher: ({ path }: { path?: string }) => path === verifyPath,
          handler: createAuthMiddleware(async (ctx) => {
            const password = ctx.body?.password;
            const { minPasswordLength, maxPasswordLength } =
              ctx.context.password.config;
            if (
              typeof password !== "string" ||
              password.length < minPasswordLength ||
              password.length > maxPasswordLength
            )
              throw new APIError("BAD_REQUEST", {
                code: "INVALID_PASSWORD",
                message: "Invalid password",
              });
          }),
        },
      ],
      after: [
        {
          // Instead of the plugin's own sending, which knows no limit.
          matcher: ({ path }: { path?: string }) => path === "/sign-up/email",
          handler: createAuthMiddleware(async (ctx) => {
            const returned = ctx.context.returned as
              { user?: { email: string } } | undefined;
            if (returned instanceof Error || !returned?.user) return;
            const { email } = returned.user;
            if (!(await mayCreateCode(email))) return;
            await otp.endpoints.sendVerificationOTP({
              body: { email, type: "email-verification" },
              context: ctx.context,
            });
          }),
        },
        {
          matcher: ({ path }: { path?: string }) => path === verifyPath,
          handler: createAuthMiddleware(async (ctx) => {
            const returned = ctx.context.returned as
              { user?: { id: string } } | undefined;
            if (returned instanceof Error || !returned?.user) return;
            const { id } = returned.user;
            const { internalAdapter, password } = ctx.context;

            // Whoever reads the mailbox owns the account, and their password
            // counts: a stranger may have signed up with this address first.
            const typed: string = ctx.body.password;
            const account = (await internalAdapter.findAccounts(id)).find(
              ({ providerId }) => providerId === "credential",
            );
            if (
              account?.password &&
              !(await password.verify({
                hash: account.password,
                password: typed,
              }))
            )
              await internalAdapter.updatePassword(
                id,
                await password.hash(typed),
              );

            // Signed in here, and not by the option of Better Auth, which
            // would do the same for every confirmation link. The admin plugin
            // refuses banned users.
            const session = await internalAdapter.createSession(id);
            const user = (await internalAdapter.findUserById(id))!;
            await setSessionCookie(ctx, { session, user });
            return ctx.json({ ...returned, token: session.token });
          }),
        },
      ],
    },
  };

  return [otp, rules] as const;
}
