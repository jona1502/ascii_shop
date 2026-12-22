/** Pure parsing and validation for the key/value `Setting` table. */

export type Settings = {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  checkoutEnabled: boolean;
  /** Mail to the operator for every new order. */
  newOrderMail: boolean;
  /** Electronic withdrawal function (§ 356a BGB): footer link and form. */
  withdrawalFunction: boolean;
};

export const MESSAGE_MAX = 280;

/** Safe values: the shop is open. Used for missing rows and database errors. */
export const defaultSettings: Settings = {
  maintenanceMode: false,
  maintenanceMessage: "",
  checkoutEnabled: true,
  newOrderMail: false,
  withdrawalFunction: false,
};

const validators: { [K in keyof Settings]: (value: unknown) => value is Settings[K] } = {
  maintenanceMode: (value): value is boolean => typeof value === "boolean",
  checkoutEnabled: (value): value is boolean => typeof value === "boolean",
  newOrderMail: (value): value is boolean => typeof value === "boolean",
  withdrawalFunction: (value): value is boolean => typeof value === "boolean",
  maintenanceMessage: (value): value is string =>
    typeof value === "string" && value.length <= MESSAGE_MAX,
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
            : `${name} must be true or false.`,
      };
    Object.assign(value, { [name]: input });
  }
  if (!Object.keys(value).length)
    return { ok: false, error: "No settings given." };
  return { ok: true, value };
}
