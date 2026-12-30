// Pure rules for the catalog admin: parsing and validating the scene form.
// No `@/` imports and no value imports, so the tests load this file directly
// and the same code runs in the browser and on the server.

import { isVisibleStatus } from "./catalog-rules.ts";
import { customScenePrefix } from "./custom-order-rules.ts";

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

/**
 * Why the private package of a custom order may not be saved like this, or
 * null. The database check covers status and featured a second time.
 */
export function customProductBlocker(next: {
  slug: string;
  status: SceneStatus;
  featured: boolean;
  primary: string | null;
}): { field: "status" | "featured" | "primary"; message: string } | null {
  const refuse = (field: "status" | "featured" | "primary", what: string) => ({
    field,
    message: `This is the private package of a custom order, it cannot ${what}.`,
  });
  if (isVisibleStatus(next.status)) return refuse("status", "be published");
  if (next.featured) return refuse("featured", "be featured");
  if (next.primary) return refuse("primary", "be a variant");
  return null;
}

/** Slugs of the private packages, not for scenes made by hand or imported. */
export function reservedSceneError(slug: string) {
  return slug.startsWith(customScenePrefix)
    ? `Slugs starting with "${customScenePrefix}" are reserved for custom orders.`
    : null;
}

const slugPattern = /^[a-z0-9_]+$/;
const maxSlugLength = 64;
/** Slugs that would clash with admin routes (/admin/catalog/new) or bucket folders. */
const reservedSlugs: readonly string[] = [
  "new",
  // Top-level folders of the buckets and of the site.
  "backups",
  "previews",
  "admin",
  "api",
];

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

/**
 * The slug in the last segment of a request path, or null when it is
 * malformed (bad percent-encoding) or not a valid slug.
 */
export function slugFromPath(pathname: string): string | null {
  let segment: string;
  try {
    segment = decodeURIComponent(pathname.split("/").at(-1) ?? "");
  } catch {
    return null;
  }
  return slugError(segment) === null ? segment : null;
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

export const sceneLimits = {
  name: 120,
  description: 2000,
  groupName: 80,
  variantLabel: 40,
};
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
    else if (text.length > sceneLimits[key])
      errors[key] = `Use at most ${sceneLimits[key]} characters.`;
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
    else if (raw.trim().length > sceneLimits[key])
      errors[key] = `Use at most ${sceneLimits[key]} characters.`;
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

/**
 * Why a scene cannot be LIVE, or null. Only LIVE has a requirement: the
 * pack must be sellable (see `isSellablePack` in catalog-rules.ts, passed in
 * as `sellable`) so a LIVE scene never charges nothing or delivers nothing.
 */
export function liveBlocker(
  status: string,
  pack: { fileCount: number; sellable: boolean },
): string | null {
  if (status !== "LIVE" || pack.sellable) return null;
  return pack.fileCount === 0
    ? "A live scene needs at least one file. Upload a file first, or keep the scene as a draft."
    : "A live scene needs a price above 0.";
}

/**
 * Why a scene cannot be deleted, or null. A live scene is set to archived or
 * draft first. A scene that was ever ordered must stay (orders and download links refer to its slug): archive it instead.
 */
export function deleteBlocker(usage: {
  orderCount: number;
  variantCount: number;
  status?: string;
}): string | null {
  if (usage.status === "LIVE")
    return "A live scene cannot be deleted. Set it to archived or draft first.";
  if (usage.orderCount > 0)
    return "This scene has been ordered, so it cannot be deleted. Archive it instead.";
  if (usage.variantCount > 0)
    return "Other scenes are variants of this scene. Delete them or move them to another primary scene first.";
  return null;
}

/** A live scene keeps at least one file. */
export function removeFileBlocker(scene: {
  status: string;
  fileCount: number;
}): string | null {
  return scene.status === "LIVE" && scene.fileCount <= 1
    ? "A live scene needs at least one file. Set the scene to draft or archived first."
    : null;
}

/**
 * Decides whether a file may be removed from a scene, from the facts read
 * inside the transaction. A sold scene needs `confirmSold` (its download
 * links change for new buyers); its storage objects always stay.
 */
export function removeFileGuard(scene: {
  status: string;
  fileCount: number;
  orderCount: number;
  confirmSold: boolean;
  deleteObject: boolean;
}): { status: 409; message: string } | null {
  if (scene.deleteObject && scene.orderCount > 0)
    return {
      status: 409,
      message:
        "Customers have bought this scene, so the file stays in storage. Remove it from the list only.",
    };
  const blocked = removeFileBlocker(scene);
  if (blocked) return { status: 409, message: blocked };
  if (scene.orderCount > 0 && !scene.confirmSold)
    return {
      status: 409,
      message:
        "Customers have bought this scene. Confirm that the file should disappear from newly created download links.",
    };
  return null;
}

/** Label as the shop's `?variant=` parameter sees it: case and punctuation do not count. */
const labelKey = (label: string | null | undefined) =>
  (label ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");

/**
 * Checks a scene's variant fields against the other scenes. A variant points
 * at a primary scene that is no variant itself, and a scene that has variants
 * cannot become one (the shop knows one level of variants). Every member of a
 * group needs a label, and labels are unique within a group (case-insensitive),
 * because the shop picks the variant by its label.
 */
export function variantProblems(
  scene: { slug: string; primary: string | null; variantLabel: string | null },
  scenes: readonly {
    slug: string;
    primary: string | null;
    variantLabel?: string | null;
  }[],
): string | null {
  const others = scenes.filter((other) => other.slug !== scene.slug);
  if (scene.primary === null)
    return !scene.variantLabel?.trim() &&
      others.some((other) => other.primary === scene.slug)
      ? "This scene has variants, so it needs a label, for example Night."
      : null;
  if (scene.primary === scene.slug)
    return "A scene cannot be its own primary scene.";
  const primary = others.find((other) => other.slug === scene.primary);
  if (!primary) return "The primary scene was not found.";
  if (primary.primary !== null)
    return "The primary scene is itself a variant. Pick the main scene of the group.";
  if (others.some((other) => other.primary === scene.slug))
    return "This scene has variants of its own, so it cannot become a variant.";
  if (!scene.variantLabel?.trim())
    return "A variant needs a label, for example Day.";
  const key = labelKey(scene.variantLabel);
  const clash = others.find(
    (other) =>
      (other.primary === scene.primary || other.slug === scene.primary) &&
      labelKey(other.variantLabel) === key,
  );
  if (clash)
    return `Another scene in this group already uses the label "${clash.variantLabel}".`;
  return null;
}

/**
 * A note for the admin after a status change, or null. The shop shows a
 * variant only through a visible primary scene (LIVE or coming soon), so a
 * live variant under a draft or archived primary is invisible, and hiding a
 * primary hides its visible variants.
 */
export function variantNotice(scene: {
  status: string;
  /** Status of this scene's primary scene; null when it has none. */
  primaryStatus: string | null;
  variantStatuses: readonly string[];
}): string | null {
  const notes: string[] = [];
  if (
    scene.primaryStatus !== null &&
    scene.status === "LIVE" &&
    !isVisibleStatus(scene.primaryStatus)
  )
    notes.push(
      "This variant is live, but its primary scene is not visible, so the shop does not show it.",
    );
  const hidden = isVisibleStatus(scene.status)
    ? 0
    : scene.variantStatuses.filter(isVisibleStatus).length;
  if (hidden)
    notes.push(
      hidden === 1
        ? "1 variant of this scene is hidden in the shop while the scene is not visible."
        : `${hidden} variants of this scene are hidden in the shop while the scene is not visible.`,
    );
  return notes.join(" ") || null;
}

/**
 * Moves a scene one step up or down in the order (sortOrder, then slug) and
 * returns the sortOrder values to write: only the scenes whose number
 * changes, after renumbering everything to 0..n-1 so ties and gaps vanish.
 * Empty when the scene is unknown or already at the edge.
 */
export function moveInOrder(
  scenes: readonly { slug: string; sortOrder: number }[],
  slug: string,
  direction: "up" | "down",
): { slug: string; sortOrder: number }[] {
  const ordered = [...scenes].sort(
    (a, b) => a.sortOrder - b.sortOrder || (a.slug < b.slug ? -1 : 1),
  );
  const from = ordered.findIndex((scene) => scene.slug === slug);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= ordered.length) return [];
  [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
  return ordered.flatMap((scene, sortOrder) =>
    scene.sortOrder === sortOrder ? [] : [{ slug: scene.slug, sortOrder }],
  );
}

/** First value of a query parameter. */
function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/** Reads the list filter from query parameters; unknown values are dropped. */
export function parseCatalogFilter(params: {
  status?: string | string[];
  category?: string | string[];
}): { status: SceneStatus | null; category: string | null } {
  const status = first(params.status);
  const category = first(params.category);
  return {
    status: isSceneStatus(status) ? status : null,
    category:
      category !== undefined && categoryPattern.test(category) ? category : null,
  };
}
