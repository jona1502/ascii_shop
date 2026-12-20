// Pure rules for the catalog admin: parsing and validating the scene form.
// No `@/` imports and no value imports, so the tests load this file directly
// and the same code runs in the browser and on the server.

export const productStatuses = [
  "DRAFT",
  "COMING_SOON",
  "LIVE",
  "ARCHIVED",
] as const;
export type SceneStatus = (typeof productStatuses)[number];

export const statusLabels: Record<SceneStatus, string> = {
  DRAFT: "Draft",
  COMING_SOON: "Coming soon",
  LIVE: "Live",
  ARCHIVED: "Archived",
};

export function isSceneStatus(value: unknown): value is SceneStatus {
  return (productStatuses as readonly unknown[]).includes(value);
}

const slugPattern = /^[a-z0-9_]+$/;
const maxSlugLength = 64;
/** Slugs that would clash with admin routes such as /admin/catalog/new. */
const reservedSlugs: readonly string[] = ["new"];

/** Null for a usable slug, else the message to show. */
export function slugError(slug: unknown): string | null {
  if (typeof slug !== "string" || !slug)
    return "Enter a slug.";
  if (slug.length > maxSlugLength)
    return `The slug can have up to ${maxSlugLength} characters.`;
  if (!slugPattern.test(slug))
    return "Use lowercase letters, digits and underscores only.";
  if (reservedSlugs.includes(slug)) return `"${slug}" is reserved.`;
  return null;
}

const maxPriceCents = 9_999_999;
const euroPattern = /^(\d{1,5})(?:[.,](\d{1,2}))?$/;

/**
 * Price in EUR as typed in a form ("3", "3.5", "3,50") or a number to
 * positive integer cents. Null for anything else, zero and prices above
 * 99,999.99. Works on the digits, never on floating point arithmetic.
 */
export function parseEuroPrice(input: unknown): number | null {
  const text =
    typeof input === "number" && Number.isFinite(input)
      ? String(input)
      : typeof input === "string"
        ? input.trim()
        : "";
  const match = euroPattern.exec(text);
  if (!match) return null;
  const cents =
    Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || 0);
  return cents > 0 && cents <= maxPriceCents ? cents : null;
}

/** Cents as the value of a price input, e.g. 1999 -> "19.99". */
export function formatEuroInput(cents: number) {
  return (cents / 100).toFixed(2);
}

export type SceneInput = {
  slug: string;
  name: string;
  description: string;
  category: string;
  /** Cents. */
  price: number;
  status: SceneStatus;
  featured: boolean;
  sortOrder?: number;
  groupName: string | null;
  variantLabel: string | null;
  /** Slug of the primary scene when this scene is a variant. */
  primary: string | null;
};

export type SceneParse<T> =
  | { ok: true; value: T }
  | { ok: false; errors: Record<string, string> };

const limits = { name: 120, description: 2000, groupName: 80, variantLabel: 40 };
const maxSortOrder = 1_000_000;
const categoryPattern = /^[a-z0-9_-]{1,64}$/;

function isBlank(value: unknown) {
  return value === undefined || value === null || value === "";
}

/**
 * Validates the scene form. On create every required field must be present
 * and the slug is read. On update only the fields that are present are
 * validated and returned (a partial update), and a slug is ignored: slugs
 * never change because orders refer to them. Unknown keys are dropped.
 * Rules that need the database (unique slug, category exists, variant links,
 * LIVE needs files) are checked by the caller.
 */
export function parseSceneInput(
  body: Record<string, unknown>,
  mode: "create",
): SceneParse<SceneInput>;
export function parseSceneInput(
  body: Record<string, unknown>,
  mode: "update",
): SceneParse<Partial<Omit<SceneInput, "slug">>>;
export function parseSceneInput(
  body: Record<string, unknown>,
  mode: "create" | "update",
): SceneParse<Partial<SceneInput>> {
  const create = mode === "create";
  const value: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  const present = (key: string) => create || Object.hasOwn(body, key);

  if (create) {
    const error = slugError(body.slug);
    if (error) errors.slug = error;
    else value.slug = body.slug;
  }

  for (const key of ["name", "description"] as const) {
    if (!present(key)) continue;
    const raw = body[key];
    const text = typeof raw === "string" ? raw.trim() : null;
    if (text === null || (key === "name" && !text))
      errors[key] = key === "name" ? "Enter a name." : "Enter a description.";
    else if (text.length > limits[key])
      errors[key] = `Use at most ${limits[key]} characters.`;
    else value[key] = text;
  }

  if (present("category")) {
    const raw = body.category;
    if (typeof raw === "string" && categoryPattern.test(raw))
      value.category = raw;
    else errors.category = "Pick a category.";
  }

  if (present("price")) {
    const cents = parseEuroPrice(body.price);
    if (cents === null)
      errors.price = "Enter a price above 0 in EUR, for example 3.00.";
    else value.price = cents;
  }

  if (present("status")) {
    if (isSceneStatus(body.status)) value.status = body.status;
    else errors.status = "Pick a status.";
  }

  if (present("featured")) {
    if (typeof body.featured === "boolean") value.featured = body.featured;
    else errors.featured = "Featured must be on or off.";
  }

  if (present("sortOrder")) {
    const raw = body.sortOrder;
    if (isBlank(raw)) value.sortOrder = undefined;
    else {
      const number =
        typeof raw === "number"
          ? raw
          : typeof raw === "string" && /^-?\d+$/.test(raw.trim())
            ? Number(raw)
            : NaN;
      if (Number.isInteger(number) && Math.abs(number) <= maxSortOrder)
        value.sortOrder = number;
      else errors.sortOrder = "Enter a whole number.";
    }
    if (!create && value.sortOrder === undefined && !errors.sortOrder)
      delete value.sortOrder;
  }

  for (const key of ["groupName", "variantLabel"] as const) {
    if (!present(key)) continue;
    const raw = body[key];
    if (isBlank(raw)) value[key] = null;
    else if (typeof raw !== "string") errors[key] = "Enter text.";
    else if (raw.trim().length > limits[key])
      errors[key] = `Use at most ${limits[key]} characters.`;
    else value[key] = raw.trim() || null;
  }

  if (present("primary")) {
    const raw = body.primary;
    if (isBlank(raw)) value.primary = null;
    else if (typeof raw === "string" && slugError(raw) === null)
      value.primary = raw;
    else errors.primary = "Pick a valid primary scene.";
  }

  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, value };
}
