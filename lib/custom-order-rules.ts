// Pure rules for custom wallpaper orders. No `@/` imports, so the tests load
// this file directly and the same code runs in the browser and on the server.
import type {
  CustomAuthor,
  CustomOrderStatus,
  OrderStatus,
} from "@prisma/client";

export const customPath = "/custom";

/** The private page of one order in the account. */
export function customAccountPath(id: string) {
  return `/account/custom/${id}`;
}

/** Fixed price of a custom motif, the one place it is set. */
export const customPriceCents = 999;

/** Name of the order item. Holds nothing personal. */
export const customItemName = "Custom wallpaper";

export const customScenePrefix = "custom_";

/** Scene of the order item and slug of the private package. */
export function customScene(id: string) {
  return `${customScenePrefix}${id}`;
}

/** The order behind a scene, or null for an ordinary one. */
export function customOrderIdOf(scene: string) {
  return /^custom_([a-z0-9]{1,41})$/.exec(scene)?.[1] ?? null;
}

export const motifs = [
  { value: "city", label: "City" },
  { value: "pet", label: "Pet" },
  { value: "vehicle", label: "Vehicle" },
  { value: "landscape", label: "Landscape" },
  { value: "other", label: "Something else" },
] as const;

/** The resolutions of a pack, empty for "not sure". */
export const screens = [
  { value: "", label: "Not sure" },
  { value: "1920x1080", label: "Full HD (1920x1080)" },
  { value: "2560x1440", label: "2K (2560x1440)" },
  { value: "3440x1440", label: "Ultrawide (3440x1440)" },
  { value: "3840x2160", label: "4K (3840x2160)" },
] as const;

export const maxLengths = { description: 1000, message: 2000 } as const;

/**
 * Text as typed, line breaks kept (at most one empty line in a row), without
 * control and invisible formatting characters. A value far over its limit is
 * only cut, one character past it, so that it stays refused.
 */
export function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  // A line break may arrive as two characters, so twice the limit can fit.
  if (value.length > 2 * maxLength) return value.slice(0, maxLength + 1);
  return value
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[\p{Cf}\p{Cs}]/gu, "")
    .replace(/(?:(?!\n)[\s\p{Cc}])+/gu, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type Brief = { motif: string; description: string; screen: string };

/** The fields as the form sends them. `rights` is "on" or empty. */
export type BriefValues = Brief & { rights: string };
export type BriefField = keyof BriefValues;
export type BriefErrors = Partial<Record<BriefField, string>>;

const choice = (value: unknown) =>
  typeof value === "string" ? value.slice(0, 20) : "";

export function readBrief(
  input: (field: BriefField) => unknown,
): BriefValues {
  return {
    motif: choice(input("motif")),
    description: cleanText(input("description"), maxLengths.description),
    screen: choice(input("screen")),
    rights: input("rights") ? "on" : "",
  };
}

const tooLong = (limit: number) => `Please use at most ${limit} characters.`;

export function checkBrief(values: BriefValues): BriefErrors {
  const errors: BriefErrors = {};
  if (!motifs.some((motif) => motif.value === values.motif))
    errors.motif = "Choose a kind of motif.";
  if (!values.description) errors.description = "Describe your motif.";
  else if (values.description.length > maxLengths.description)
    errors.description = tooLong(maxLengths.description);
  if (!screens.some((screen) => screen.value === values.screen))
    errors.screen = "Choose a screen from the list.";
  if (!values.rights)
    errors.rights = "Please confirm that you have the rights to this motif.";
  return errors;
}

/** A message with files needs no text. */
export function checkMessage(value: unknown, hasFiles = false) {
  const body = cleanText(value, maxLengths.message);
  const error = !body && !hasFiles
    ? "Enter a message."
    : body.length > maxLengths.message
      ? tooLong(maxLengths.message)
      : null;
  return { body, error };
}

export const customerStatusLabels: Record<CustomOrderStatus, string> = {
  DRAFT: "Not paid",
  IN_PROGRESS: "In the works",
  PREVIEW: "Preview ready",
  APPROVED: "Approved",
  DELIVERED: "Delivered",
};

export const adminStatusLabels: Record<CustomOrderStatus, string> = {
  DRAFT: "Draft",
  IN_PROGRESS: "In progress",
  PREVIEW: "Waiting for customer",
  APPROVED: "Approved, to deliver",
  DELIVERED: "Delivered",
};

/** Paid and not delivered. */
export const openStatuses = [
  "IN_PROGRESS",
  "PREVIEW",
  "APPROVED",
] as const satisfies readonly CustomOrderStatus[];

/** The statuses of the order under which the customer can no longer write. */
export const lockedOrderStatuses = [
  "REFUNDED",
  "DISPUTED",
] as const satisfies readonly OrderStatus[];

/**
 * Whether an order still waits for its files, so that nothing of it may be
 * downloaded or linked. Also true for a payment that found no draft.
 */
export function awaitsDelivery(
  customOrder: { status: CustomOrderStatus } | null | undefined,
  scenes: readonly string[],
) {
  if (customOrder) return customOrder.status !== "DELIVERED";
  return scenes.some((scene) => customOrderIdOf(scene) !== null);
}

export type CustomActor = "customer" | "shop" | "webhook";

const moves: Record<
  CustomOrderStatus,
  Partial<Record<CustomOrderStatus, readonly CustomActor[]>>
> = {
  DRAFT: { IN_PROGRESS: ["webhook"] },
  IN_PROGRESS: { PREVIEW: ["shop"], DELIVERED: ["shop"] },
  // The customer goes back by writing, approves with the button.
  PREVIEW: {
    IN_PROGRESS: ["shop", "customer"],
    APPROVED: ["customer"],
    DELIVERED: ["shop"],
  },
  APPROVED: { IN_PROGRESS: ["shop", "customer"], DELIVERED: ["shop"] },
  DELIVERED: {},
};

export function canMove(
  from: CustomOrderStatus,
  to: CustomOrderStatus,
  actor: CustomActor,
) {
  return moves[from][to]?.includes(actor) ?? false;
}

export type { CustomAuthor, CustomOrderStatus };

// DRAFT, pending review by a lawyer (docs/plans/custom-anfragen.md). Kept
// within the 500 characters of a Stripe metadata value.
export const customConsentText =
  "I ask you to start work on my custom wallpaper before the withdrawal " +
  "period ends. I understand that I lose my right of withdrawal once the " +
  "finished files are delivered to me with my consent.";

/** Why an account with paid work outstanding is not deleted by its owner. */
export const customDeletionMessage =
  "You have a paid custom wallpaper that has not been delivered yet, so your " +
  "account cannot be deleted. To cancel it, write to us in the chat of the " +
  "order or to support. Deletion works after delivery or a refund.";

export const paymentUncheckedMessage =
  "We could not check an open payment of this account, so nothing was " +
  "deleted. Please try again later.";

/** Of the refusals above, so that the settings show its message. */
export const customDeletionCode = "CUSTOM_ORDER_OPEN";

const HOUR = 60 * 60 * 1000;

/** Counted per account with `consume` of lib/rate-limit.ts. */
export const customLimits = {
  order: { limit: 5, windowMs: HOUR },
  message: { limit: 30, windowMs: HOUR },
  /** One per picture or video. */
  upload: { limit: 30, windowMs: HOUR },
} as const;

export function customLimitKey(kind: keyof typeof customLimits, userId: string) {
  return `custom:${kind}:${userId}`;
}

const imageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const MB = 1024 * 1024;

export const attachmentLimits = {
  perMessage: 4,
  CUSTOMER: { types: imageTypes, maxBytes: 10 * MB },
  SHOP: { types: [...imageTypes, "video/mp4"], maxBytes: 50 * MB },
} as const;

/** Where the files of one order lie in the private bucket. */
export function attachmentPrefix(customOrderId: string) {
  return `custom-orders/${customOrderId}/`;
}
