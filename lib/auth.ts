import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { twoFactor } from "better-auth/plugins/two-factor";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { adminPluginPaths } from "@/lib/admin-paths";
import { prisma } from "@/lib/db";
import { sendAuthMail } from "@/lib/email";
import { clientIpOptions } from "@/lib/security-rules";
import { isBannedUser } from "@/lib/session-rules";
import { secondFactorPaths, twoFactorPluginPaths } from "@/lib/two-factor-rules";

function configureAuth() {
  return betterAuth({
    appName: "ASCII Shop",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    disabledPaths: [...adminPluginPaths, ...twoFactorPluginPaths],
    // Sign-in with a second factor creates no session until the code is right.
    // Only the admin can set one up, see app/api/two-factor.
    plugins: [admin({ adminRoles: ["admin"], defaultRole: "user" }), twoFactor()],
    session: {
      additionalFields: {
        twoFactorVerifiedAt: { type: "date", required: false, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // Always set: the plugin copies the old session when it replaces one,
          // and no other way of creating a session may inherit the mark.
          before: async (session, context) => ({
            data: {
              ...session,
              twoFactorVerifiedAt:
                context?.path && secondFactorPaths.includes(context.path)
                  ? new Date()
                  : null,
            },
          }),
        },
      },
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
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: ({ user, url }) =>
        sendAuthMail(user.email, url, "verify", user.id),
      afterEmailVerification: async (user) => {
        await prisma.order.updateMany({
          where: {
            userId: null,
            email: { equals: user.email, mode: "insensitive" },
          },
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
