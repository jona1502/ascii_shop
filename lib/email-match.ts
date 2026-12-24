// No imports, so the tests of the files that use it can load them directly.

/**
 * Filter for rows that hold one of the addresses: exact, ignoring case. Use it
 * for every comparison of addresses. `equals` with `mode: "insensitive"` is not
 * exact: Prisma sends it as ILIKE, which reads "_" and "%" as wildcards.
 */
export function sameEmail(...addresses: string[]) {
  return { in: addresses, mode: "insensitive" as const };
}
