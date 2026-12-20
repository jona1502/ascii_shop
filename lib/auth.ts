import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { sendAuthMail } from "@/lib/email";

/**
 * HTTP endpoints of the admin plugin, all switched off. The admin area calls
 * /api/admin/* instead, where every action is origin checked and audited.
 * The plugin is only here for its ban state and the sign-in check.
 */
const adminPluginPaths = [
  "/admin/set-role",
  "/admin/get-user",
  "/admin/create-user",
  "/admin/update-user",
  "/admin/list-users",
  "/admin/list-user-sessions",
  "/admin/unban-user",
  "/admin/ban-user",
  "/admin/impersonate-user",
  "/admin/stop-impersonating",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
  "/admin/remove-user",
  "/admin/set-user-password",
  "/admin/has-permission",
];

function configureAuth() {
  return betterAuth({
    appName: "ASCII Shop",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    disabledPaths: adminPluginPaths,
    plugins: [admin({ adminRoles: ["admin"], defaultRole: "user" })],
    advanced: {
      backgroundTasks: { handler: (task) => after(() => task) },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendAuthMail(user.email, url, "reset"),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: ({ user, url }) =>
        sendAuthMail(user.email, url, "verify"),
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
          sendAuthMail(user.email, url, "change"),
      },
      deleteUser: {
        enabled: true,
        sendDeleteAccountVerification: ({ user, url }) =>
          sendAuthMail(user.email, url, "delete"),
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
  return getAuth().api.getSession({ headers: requestHeaders });
});
