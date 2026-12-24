// The operator's own data as the order mail and the imprint show it. It comes
// from the environment and has no default. No imports, so the tests load it.

type Env = Record<string, string | undefined>;

export type Seller = {
  name: string;
  address: string[];
  contact: string[];
};

const variables = ["SELLER_NAME", "SELLER_ADDRESS", "SELLER_CONTACT"];

/** "|" separates lines, since a .env file holds one line per value. */
const lines = (value: string | undefined) =>
  (value ?? "")
    .split("|")
    .map((line) => line.trim())
    .filter(Boolean);

/** Undefined while anything is missing: half a provider block is worse. */
export function sellerDetails(env: Env): Seller | undefined {
  const [name, address, contact] = variables.map((key) => lines(env[key]));
  return name.length && address.length && contact.length
    ? { name: name.join(" "), address, contact }
    : undefined;
}

export function sellerTaxNote(env: Env) {
  return env.SELLER_TAX_NOTE?.trim() || undefined;
}

/** For the health page. Names variables, never their values. */
export function sellerStatus(env: Env) {
  const missing = variables.filter((key) => !lines(env[key]).length);
  return missing.length
    ? {
        status: "error" as const,
        detail: `Not shown in mails or on the imprint (missing ${missing.join(", ")})`,
      }
    : { status: "ok" as const, detail: "Set" };
}
