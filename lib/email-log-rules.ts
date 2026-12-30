// Pure rules for the mail log. No app imports, so the tests can load this file
// directly.

export type AuthMailKind = "verify" | "reset" | "delete" | "change";
export type MailKind =
  | AuthMailKind
  | "order"
  | "order_renewed"
  | "withdrawal"
  // Confirmation of a paid custom order: order-delivery asks if it was sent.
  | "custom_order"
  // Something new in the chat of a custom order.
  | "custom_message";

export const maxMailErrorLength = 300;

export function orderMailKind(renewed: boolean): MailKind {
  return renewed ? "order_renewed" : "order";
}

// Applied in this order: whole URLs first, then what is left of secrets.
const redactions: [RegExp, string][] = [
  // Anything with a scheme, including database connection strings.
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]*/gi, "[url]"],
  // Links without a scheme or relative paths that carry a query string.
  [/[^\s"'<>?]*\?[^\s"'<>=]*=[^\s"'<>]*/g, "[url]"],
  // Authorization header values.
  [/\b(bearer|basic)\s+[\w.~+/=-]+/gi, "$1 [redacted]"],
  // Credentials given as name and value.
  [
    /((?:token|secret|password|signature|credential|api[_-]?key|access[_-]?key)[\w-]*["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/gi,
    "$1[redacted]",
  ],
  // Provider keys and JSON web tokens.
  [/\b(?:re|sk|rk|whsec)_[\w-]{8,}/g, "[redacted]"],
  [/\beyJ[\w-]*\.[\w-]*\.[\w-]*/g, "[redacted]"],
];

/** Long strings mixing letters and digits are taken to be tokens. */
function redactOpaque(text: string) {
  return text.replace(/[\w+=-]{32,}/g, (word) =>
    /\d/.test(word) && /[a-z]/i.test(word) ? "[redacted]" : word,
  );
}

/**
 * The error text that may be stored in the mail log: one short line without
 * links, tokens or credentials.
 */
export function mailLogError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const clean = redactOpaque(
    redactions.reduce(
      (text, [pattern, replacement]) => text.replace(pattern, replacement),
      message,
    ),
  )
    .replace(/\s+/g, " ")
    .trim();
  return clean.slice(0, maxMailErrorLength) || "Unknown error";
}
