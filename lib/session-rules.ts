// No imports on purpose, so the tests can load this file directly.

/**
 * True while a ban is in force: banned and either no end date or an end date
 * in the future. A ban with a past end date counts as lifted.
 */
export function isBannedUser(
  user: { banned?: boolean | null; banExpires?: Date | string | null } | null | undefined,
  now = new Date(),
) {
  if (!user?.banned) return false;
  if (!user.banExpires) return true;
  return new Date(user.banExpires).getTime() > now.getTime();
}
