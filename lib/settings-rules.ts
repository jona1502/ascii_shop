/** Pure parsing and validation for the key/value `Setting` table. */
import {
  maxPercent,
  maxQuantity,
  maxSteps,
  minQuantity,
  parseSteps,
  type DiscountStep,
} from "./discount-rules.ts";

export type Settings = {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  checkoutEnabled: boolean;
  /** Mail to the operator for every new order. */
  newOrderMail: boolean;
  /** Electronic withdrawal function (§ 356a BGB): footer link and form. */
  withdrawalFunction: boolean;
  /** Count purchases per campaign name, see lib/campaign-purchases.ts. */
  campaignPurchases: boolean;
  /** Empty: no quantity discount. */
  quantityDiscounts: DiscountStep[];
  /** Customers can enter Stripe promotion codes on the payment page. */
  promotionCodes: boolean;
  /** Banner in the shop that advertises one code, see lib/promo-banner.ts. */
  promoBanner: boolean;
  promoText: string;
  /** Stripe id of the promotion code the banner belongs to, or empty. */
  promoCode: string;
  /** Take new custom wallpaper orders on /custom. Running chats stay open. */
  customOrders: boolean;
  /** No new order while this many paid ones are not delivered. */
  customOrderLimit: number;
};

export const MESSAGE_MAX = 280;
export const maxCustomOrderLimit = 100;

/** Safe values: the shop is open. Used for missing rows and database errors. */
export const defaultSettings: Settings = {
  maintenanceMode: false,
  maintenanceMessage: "",
  checkoutEnabled: true,
  newOrderMail: false,
  withdrawalFunction: false,
  campaignPurchases: false,
  quantityDiscounts: [],
  promotionCodes: false,
  promoBanner: false,
  promoText: "",
  promoCode: "",
  customOrders: false,
  customOrderLimit: 5,
};

const validators: { [K in keyof Settings]: (value: unknown) => value is Settings[K] } = {
  maintenanceMode: (value): value is boolean => typeof value === "boolean",
  checkoutEnabled: (value): value is boolean => typeof value === "boolean",
  newOrderMail: (value): value is boolean => typeof value === "boolean",
  withdrawalFunction: (value): value is boolean => typeof value === "boolean",
  campaignPurchases: (value): value is boolean => typeof value === "boolean",
  promotionCodes: (value): value is boolean => typeof value === "boolean",
  quantityDiscounts: (value): value is DiscountStep[] =>
    parseSteps(value) !== null,
  maintenanceMessage: (value): value is string =>
    typeof value === "string" && value.length <= MESSAGE_MAX,
  promoBanner: (value): value is boolean => typeof value === "boolean",
  promoText: (value): value is string =>
    typeof value === "string" && value.length <= MESSAGE_MAX,
  promoCode: (value): value is string =>
    typeof value === "string" &&
    (value === "" ||
      /^(promo_[A-Za-z0-9]{1,100}|first-order-[A-Z0-9-]{3,30})$/.test(value)),
  customOrders: (value): value is boolean => typeof value === "boolean",
  customOrderLimit: (value): value is number =>
    Number.isInteger(value) &&
    (value as number) >= 1 &&
    (value as number) <= maxCustomOrderLimit,
};

const keys = Object.keys(validators) as (keyof Settings)[];

/** Builds settings from stored rows. Unknown or invalid rows fall back per key. */
export function parseSettings(
  rows: { key: string; value: unknown }[],
): Settings {
  const result: Settings = { ...defaultSettings };
  for (const { key, value } of rows) {
    if (!keys.includes(key as keyof Settings)) continue;
    const name = key as keyof Settings;
    if (validators[name](value)) Object.assign(result, { [name]: value });
  }
  return result;
}

export function checkoutOpen(settings: Settings) {
  return !settings.maintenanceMode && settings.checkoutEnabled;
}

export const checkoutClosedMessage =
  "Checkout is paused right now. Please try again later.";

/** Text for the site-wide banner, or null when maintenance mode is off. */
export function bannerText(settings: Settings) {
  if (!settings.maintenanceMode) return null;
  return (
    settings.maintenanceMessage.trim() ||
    "The shop is under maintenance. Checkout is paused for now."
  );
}

export const stepsError = `Use at most ${maxSteps} steps. Scenes must be ${minQuantity} to ${maxQuantity} and the discount 1 to ${maxPercent} percent, both growing from step to step.`;

export type SettingsInput =
  | { ok: true; value: Partial<Settings> }
  | { ok: false; error: string };

/** Validates a partial update from the admin form. Strings are trimmed. */
export function validateSettingsInput(
  body: Record<string, unknown>,
): SettingsInput {
  const value: Partial<Settings> = {};
  for (const [key, raw] of Object.entries(body)) {
    if (!keys.includes(key as keyof Settings))
      return { ok: false, error: `Unknown setting: ${key}.` };
    const name = key as keyof Settings;
    const input = typeof raw === "string" ? raw.trim() : raw;
    if (!validators[name](input))
      return {
        ok: false,
        error:
          name === "maintenanceMessage"
            ? `The message must be text of at most ${MESSAGE_MAX} characters.`
            : name === "quantityDiscounts"
              ? stepsError
              : name === "promoText"
                ? `The banner text must be text of at most ${MESSAGE_MAX} characters.`
                : name === "promoCode"
                  ? "Choose a discount code from the list."
                  : name === "customOrderLimit"
                    ? `The limit of open custom orders must be a whole number from 1 to ${maxCustomOrderLimit}.`
                    : `${name} must be true or false.`,
      };
    // Without extra fields that a request may have added to a step.
    Object.assign(value, {
      [name]: name === "quantityDiscounts" ? parseSteps(input) : input,
    });
  }
  if (!Object.keys(value).length)
    return { ok: false, error: "No settings given." };
  return { ok: true, value };
}
