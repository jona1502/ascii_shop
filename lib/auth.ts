import { betterAuth } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import { admin } from "better-auth/plugins";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import {
  adminPluginPaths,
  unusedCodePaths,
  unusedSessionPaths,
} from "@/lib/admin-paths";
import { prisma } from "@/lib/db";
import { eraseForDeletion } from "@/lib/account-deletion";
import { discardFiles } from "@/lib/custom-files";
import { findUnfulfilled } from "@/lib/custom-order-erase";
import {
  customDeletionCode,
  customDeletionMessage,
} from "@/lib/custom-order-rules";
import { sendAuthMail } from "@/lib/email";
import { emailCodePlugins, refuseConfirmed } from "@/lib/email-code";
import { sameEmail } from "@/lib/email-match";
import { clientIpOptions } from "@/lib/security-rules";
import { isBannedUser } from "@/lib/session-rules";

const deletionRefused = (message: string) =>
  new APIError("BAD_REQUEST", { message, code: customDeletionCode });

/**
 * The deletion is confirmed by mail, so `beforeDelete` alone would refuse only
 * after the link. This says it at the request already, and leads a link that
 * was sent before the order back to the settings, which explain it.
 */
const refuseDeletion = createAuthMiddleware(async (ctx) => {
  const link = ctx.path === "/delete-user/callback";
  if (!link && ctx.path !== "/delete-user") return;
  const session = await getSessionFromCtx(ctx);
  if (!session) return;
  const waiting = await findUnfulfilled(prisma, { userId: session.user.id });
  if (!waiting.length) return;
  if (link) throw ctx.redirect("/account/settings");
  throw deletionRefused(customDeletionMessage);
});

function configureAuth() {
  return betterAuth({
    appName: "ASCII Shop",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    disabledPaths: [
      ...adminPluginPaths,
      ...unusedSessionPaths,
      ...unusedCodePaths,
      // Would mail a confirmation link: addresses are confirmed by code.
      "/send-verification-email",
    ],
    hooks: { before: refuseDeletion },
    plugins: [
      admin({ adminRoles: ["admin"], defaultRole: "user" }),
      ...emailCodePlugins(),
    ],
    // As tight as the sign-in. Sending a code keeps the 3 a minute of the
    // plugin, the same as for other mails.
    rateLimit: {
      customRules: { "/email-otp/verify-email": { window: 10, max: 3 } },
    },
    advanced: {
      ipAddress: clientIpOptions,
      backgroundTasks: { handler: (task) => after(() => task) },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendAuthMail(user.email, url, "reset", user.id),
    },
    // Links only confirm the new address after a change of email. Links from
    // before the codes keep working until they expire.
    emailVerification: {
      sendOnSignUp: false,
      sendVerificationEmail: ({ user, url }) =>
        sendAuthMail(user.email, url, "verify", user.id),
      beforeEmailVerification: refuseConfirmed,
      afterEmailVerification: async (user) => {
        await prisma.order.updateMany({
          where: { userId: null, email: sameEmail(user.email) },
          data: { userId: user.id },
        });
      },
    },
    user: {
      additionalFields: {
        // Set only by ensureAdmin() from ADMIN_EMAIL, never by sign-up input.
        role: { type: "string", defaultValue: "user", input: false },
      },
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: ({ user, url }) =>
          sendAuthMail(user.email, url, "change", user.id),
      },
      deleteUser: {
        enabled: true,
        sendDeleteAccountVerification: ({ user, url }) =>
          sendAuthMail(user.email, url, "delete", user.id),
        // Before the account goes: the database then clears `userId`.
        beforeDelete: async (user) => {
          const { refused, attachmentKeys = [] } = await eraseForDeletion(user.id);
          if (refused) throw deletionRefused(refused);
          // Not awaited: a slow storage must not hold up the deletion.
          void discardFiles(attachmentKeys);
        },
        // Without the account nobody could find or anonymize these rows. Mails
        // about orders stay with the order.
        afterDelete: async (user) => {
          await prisma.emailLog.deleteMany({
            where: { userId: user.id, orderId: null },
          });
        },
      },
    },
  });
}

let instance: ReturnType<typeof configureAuth> | undefined;

export function getAuth() {
  instance ??= configureAuth();
  return instance;
}

export const getSession = cache(async () => {
  const requestHeaders = await headers();
  if (!requestHeaders.has("cookie")) return null;
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  // A ban deletes the sessions, but a session created or kept around before
  // that must not count either: treat a banned user as signed out everywhere.
  if (!session || isBannedUser(session.user)) return null;
  return session;
});
