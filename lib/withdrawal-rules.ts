// Pure rules for the electronic withdrawal function (§ 356a BGB). No `@/`
// imports, so the tests load this file directly.

export const withdrawalPath = "/withdraw";

export const maxLengths = {
  name: 100,
  orderNumber: 60,
  email: 254,
  items: 300,
} as const;

export type Field = keyof typeof maxLengths;
export type Values = Record<Field, string>;
export type Errors = Partial<Record<Field, string>>;

export type Declaration = {
  name: string;
  /** As the sender typed it: a wrong number is still a declaration. */
  orderNumber: string;
  email: string;
  /** Empty for the whole order. */
  items: string;
};

/** One address only: nothing that would let a mail go to a second one. */
const localForbidden = /[\s<>()[\]",;:]/;
const domainForbidden = /[\s<>()[\]"',;:?&#%]/;

/**
 * Valid in a local part, but not here: "=?" starts an encoded word that a mail
 * program may decode into another address, and a host name with a path or query
 * can be read as a link.
 */
const unsafeLocalPart =
  /=\?|(^|[^\p{L}\p{N}])www\.|\.\p{L}{2,}[/?#]/iu;

/** Linear: split at the "@", then look at each character once. */
export function isEmail(value: string) {
  const [local, domain = "", ...more] = value.split("@");
  return (
    !more.length &&
    local !== "" &&
    !localForbidden.test(local) &&
    !unsafeLocalPart.test(local) &&
    !domainForbidden.test(domain) &&
    // A dot with something on both sides.
    domain.slice(1, -1).includes(".")
  );
}

/**
 * Name and items are repeated in a mail to an address the sender chooses, so
 * they must not carry anything a mail program turns into a link.
 */
const linkLike =
  /:\/\/|www\.|@|[\p{L}\p{N}-][.\u3002\uFF0E\uFF61]\p{L}{2,}/iu;

const orderNumberPattern = /^[\p{L}\p{N} #_\-/]+$/u;

/**
 * One line without control or invisible formatting characters. A value over its
 * limit is only cut, one character past it so that it stays refused: no pattern
 * runs over what a sender made huge.
 */
function clean(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  if (value.length > maxLength) return value.slice(0, maxLength + 1);
  return value
    .replace(/[\s\p{Cc}]+/gu, " ")
    .replace(/\p{Cf}/gu, "")
    .trim();
}

export function readValues(input: (field: Field) => unknown): Values {
  const read = (field: Field) => clean(input(field), maxLengths[field]);
  return {
    name: read("name"),
    orderNumber: read("orderNumber"),
    email: read("email"),
    items: read("items"),
  };
}

const noLinks = "Please leave out links and web or email addresses.";

/** Only ever called with a value within its limit. */
const checks: Record<Field, (value: string) => string | undefined> = {
  name: (value) => {
    if (!value) return "Enter your name.";
    if (linkLike.test(value)) return noLinks;
  },
  orderNumber: (value) => {
    if (!/[\p{L}\p{N}]/u.test(value)) return "Enter your order number.";
    if (!orderNumberPattern.test(value))
      return "Use letters, digits, spaces and # - _ / only.";
  },
  email: (value) => {
    if (!isEmail(value)) return "Enter an email address.";
  },
  items: (value) => {
    if (linkLike.test(value)) return noLinks;
  },
};

export function checkDeclaration(values: Values): Errors {
  const errors: Errors = {};
  for (const field of Object.keys(maxLengths) as Field[]) {
    const value = values[field];
    const error =
      value.length > maxLengths[field]
        ? `Please use at most ${maxLengths[field]} characters.`
        : checks[field](value);
    if (error) errors[field] = error;
  }
  return errors;
}

/** What an order number is matched by: order ids are lower case. */
export function orderKey(orderNumber: string) {
  return orderNumber.replace(/[\s#]/g, "").toLowerCase();
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const limitPrefix = "withdraw:";

/**
 * The same declaration again within this time is the same one: a double click
 * or a reloaded result page.
 */
export const repeatWindowMs = 10 * 60 * 1000;

/**
 * Stored declarations. `total` bounds the table against senders with many
 * addresses. All three count the same, whether an order exists or not.
 */
export const storeLimits = {
  network: { limit: 5, windowMs: HOUR },
  order: { limit: 5, windowMs: DAY },
  total: { limit: 500, windowMs: DAY },
} as const;

/**
 * Confirmations to an address that is not the one of the named order. Checked
 * after the response, so nobody can tell from it whether an order exists.
 */
export const strangerMailLimits = {
  recipient: { limit: 2, windowMs: DAY },
  total: { limit: 20, windowMs: DAY },
} as const;

export type MatchState = "match" | "other-email" | "no-order";

export function matchState(
  email: string,
  order: { email: string } | null | undefined,
): MatchState {
  if (!order) return "no-order";
  return order.email.toLowerCase() === email.toLowerCase()
    ? "match"
    : "other-email";
}

export const matchLabels: Record<MatchState, string> = {
  match: "Matches the order",
  "other-email": "Order found, other email address",
  "no-order": "No order with this number",
};

const receipt = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Europe/Berlin",
  timeZoneName: "short",
});

/** Date and time of receipt, as the sender and the admin read it. */
export const receiptTime = (date: Date) => receipt.format(date);

export const declarationText = (orderNumber: string) =>
  `I withdraw from the contract for order ${orderNumber}.`;

export type AdminStatus = "open" | "handled" | "all";

export function parseStatus(value: string | string[] | undefined): AdminStatus {
  return value === "handled" || value === "all" ? value : "open";
}
