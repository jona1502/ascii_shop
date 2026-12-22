import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { adminAccess } from "@/lib/two-factor-rules";

const MIN_PASSWORD_LENGTH = 12;

/**
 * Creates or updates the admin account from ADMIN_EMAIL and ADMIN_PASSWORD.
 * Runs once at server start (see instrumentation.ts). Idempotent: the
 * password hash is only rewritten when the password in the env changed.
 * A ban on the admin account is lifted, so ADMIN_EMAIL always signs in.
 * Any other account that still has the admin role is demoted, so changing
 * ADMIN_EMAIL moves the role instead of adding a second admin. A demoted
 * account loses its second factor and sessions: as a customer it could not
 * manage the factor, and nothing else would remove it.
 * The second factor of the admin is never touched here, not even for a new
 * password. Only scripts/reset-admin-2fa.mjs removes it.
 */
export async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || !password) return;
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(
      `[admin] ADMIN_PASSWORD needs at least ${MIN_PASSWORD_LENGTH} characters; admin account not created.`,
    );
    return;
  }

  const { hashPassword, verifyPassword } = await import("better-auth/crypto");

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      role: "admin",
      emailVerified: true,
      banned: false,
      banReason: null,
      banExpires: null,
    },
    create: {
      id: crypto.randomUUID(),
      email,
      name: "Admin",
      role: "admin",
      emailVerified: true,
    },
  });

  await demoteOtherAdmins(user.id);

  const account = await prisma.account.findFirst({
    where: { userId: user.id, providerId: "credential" },
  });
  if (account?.password && (await verifyPassword({ hash: account.password, password }))) {
    return;
  }

  const hash = await hashPassword(password);
  if (account) {
    await prisma.account.update({
      where: { id: account.id },
      data: { password: hash },
    });
    // A changed admin password signs out existing admin sessions.
    await prisma.session.deleteMany({ where: { userId: user.id } });
  } else {
    await prisma.account.create({
      data: {
        id: crypto.randomUUID(),
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: hash,
      },
    });
  }
  console.info(`[admin] admin account ready: ${email}`);
}

/** All or nothing: a demoted account must never keep a factor. */
async function demoteOtherAdmins(adminId: string) {
  await prisma.$transaction(async (tx) => {
    const others = await tx.user.findMany({
      where: { role: "admin", id: { not: adminId } },
      select: { id: true },
    });
    if (!others.length) return;
    const ids = others.map((other) => other.id);
    await tx.twoFactor.deleteMany({ where: { userId: { in: ids } } });
    await tx.session.deleteMany({ where: { userId: { in: ids } } });
    await tx.user.updateMany({
      where: { id: { in: ids } },
      data: { role: "user", twoFactorEnabled: false },
    });
  });
}

export function isAdmin(user: { role?: string | null } | undefined | null) {
  return user?.role === "admin";
}

/**
 * For admin pages: guests go to sign-in, signed-in non-admins get a 404, and
 * an admin whose session has not passed the second factor goes to /two-factor.
 */
export async function requireAdmin() {
  const session = await getSession();
  const access = adminAccess(session);
  if (!session) redirect("/sign-in");
  if (access === "forbidden") notFound();
  if (access !== "ok") redirect("/two-factor");
  return session;
}
