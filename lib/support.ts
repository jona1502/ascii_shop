// No imports on purpose, so the tests can load this file directly.

/** Characters that would turn the address into more than one mailto target. */
const address = /^[^\s@<>()[\]"',;:?&#%]+@[^\s@<>()[\]"',;:?&#%]+\.[^\s@<>()[\]"',;:?&#%]+$/;

/**
 * The support address from SUPPORT_EMAIL, or undefined while there is none.
 * Read it at runtime and show no contact at all without it.
 */
export function supportEmail(value: string | undefined) {
  const email = value?.trim();
  return email && address.test(email) ? email : undefined;
}
