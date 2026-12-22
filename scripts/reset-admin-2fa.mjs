#!/usr/bin/env node
// Recovery when the admin has lost the authenticator app and the backup codes.
// Needs server access, on the server:
//   docker compose exec web node scripts/reset-admin-2fa.mjs
// Removes the second factor of the ADMIN_EMAIL account and signs it out
// everywhere. It runs once; the next sign-in asks for the password and forces a
// new setup. The server itself never does this.
import { PrismaClient } from "@prisma/client";

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const prisma = new PrismaClient();

try {
  const user = email
    ? await prisma.user.findUnique({ where: { email } })
    : null;
  if (user?.role !== "admin") {
    throw new Error("No admin account for ADMIN_EMAIL. Nothing was changed.");
  }
  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId: user.id } }),
    prisma.user.update({
      where: { id: user.id },
      data: { twoFactorEnabled: false },
    }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
    // Lifts the block after too many wrong codes or passwords.
    prisma.rateLimit.deleteMany({
      where: {
        key: {
          in: ["2fa", "2fa-day", "2fa-password"].map(
            (limit) => `${limit}:${user.id}`,
          ),
        },
      },
    }),
    prisma.auditLog.create({
      data: {
        actorEmail: "server command line",
        action: "two-factor.reset",
        targetType: "user",
        targetId: user.id,
      },
    }),
  ]);
  console.warn(
    `[admin] SECOND FACTOR RESET for ${email}. Sign in now and set it up again: until then the password alone is enough to enrol a device.`,
  );
} catch (error) {
  console.error(
    "[admin] reset failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
