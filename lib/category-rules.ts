// Pure rules for categories. No `@/` imports and no value imports besides
// relative .ts ones, so the tests load this file directly and the same code
// runs in the browser and on the server.

import type { SceneParse } from "./catalog-admin";
import { isVisibleStatus } from "./catalog-rules.ts";
import { listingProducts } from "./variants.ts";
import type { Product } from "./types";

export const categoryLimits = { slug: 64, name: 40, description: 500 };

const slugPattern = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const sceneSlugPattern = /^[a-z0-9_]{1,64}$/;

/**
 * Top level paths of the shop and folders of the buckets, which a category slug
 * should not read like, plus "new" and "reorder": static routes of the admin,
 * which would win over the page and the API of such a category.
 */
const reservedSlugs: readonly string[] = [
  "account",
  "admin",
  "api",
  "backups",
  "cart",
  "category",
  "checkout",
  "custom",
  "download",
  "forgot-password",
  "help",
  "imprint",
  "install",
  "new",
  "previews",
  "privacy",
  "product",
  "reorder",
  "sign-in",
  "sign-up",
  "terms",
  "withdraw",
  "withdrawal",
];

/** Null for a usable slug of a new category, else the message to show. */
export function categorySlugError(slug: unknown): string | null {
  if (typeof slug !== "string" || !slug) return "Enter a slug.";
  if (slug.length > categoryLimits.slug)
    return `The slug can have up to ${categoryLimits.slug} characters.`;
  if (!slugPattern.test(slug))
    return "Use lowercase letters and digits, joined by - or _.";
  if (reservedSlugs.includes(slug)) return `"${slug}" is reserved.`;
  return null;
}

/**
 * Whether the shop offers a category: navbar, home page, category page and
 * sitemap. `sceneCount` counts its listed scenes (visible, no variant).
 */
export function isListedCategory(category: {
  hidden: boolean;
  sceneCount: number;
}) {
  return !category.hidden && category.sceneCount > 0;
}

/**
 * The scene whose preview illustrates a category: the chosen one as long as
 * the shop shows it in this category, else the first listed one.
 */
export function coverSceneOf(
  category: { slug: string; coverScene: string | null },
  catalog: readonly Product[],
): string | undefined {
  const chosen = catalog.find(
    (scene) =>
      scene.slug === category.coverScene && scene.category === category.slug,
  );
  return (
    chosen ??
    listingProducts([...catalog]).find(
      (scene) => scene.category === category.slug,
    )
  )?.slug;
}

/**
 * The cover options of the edit form: the visible scenes of the category, plus
 * the stored cover while it still belongs to it. The form sends every value,
 * so a cover that is not offered would be cleared by the next save.
 */
export function coverChoices(
  scenes: readonly { slug: string; name: string; status: string }[],
  stored: string | null,
) {
  const options = scenes
    .filter(
      (scene) => isVisibleStatus(scene.status) || scene.slug === stored,
    )
    .map(({ slug, name, status }) => ({
      slug,
      label: `${name} (${slug})${isVisibleStatus(status) ? "" : ", not visible"}`,
    }));
  return {
    options,
    selected: options.some((option) => option.slug === stored) ? stored! : "",
  };
}

/** Why a category cannot be deleted, or null. */
export function categoryDeleteBlocker(sceneCount: number): string | null {
  if (!sceneCount) return null;
  const scenes = sceneCount === 1 ? "1 scene" : `${sceneCount} scenes`;
  return `This category has ${scenes}. Move them to another category first, or hide it.`;
}

export type CategoryInput = {
  slug: string;
  name: string;
  description: string;
  hidden: boolean;
  coverScene: string | null;
};

/**
 * Validates the category form. On create the slug and name are required. On
 * update only the fields that are present are validated and returned, and a
 * slug is ignored: it is part of public addresses and never changes.
 */
export function parseCategoryInput(
  body: Record<string, unknown>,
  mode: "create",
): SceneParse<CategoryInput>;
export function parseCategoryInput(
  body: Record<string, unknown>,
  mode: "update",
): SceneParse<Partial<Omit<CategoryInput, "slug">>>;
export function parseCategoryInput(
  body: Record<string, unknown>,
  mode: "create" | "update",
): SceneParse<Partial<CategoryInput>> {
  const create = mode === "create";
  const value: Partial<CategoryInput> = {};
  const errors: Record<string, string> = {};
  const present = (key: string) => create || Object.hasOwn(body, key);

  if (create) {
    const error = categorySlugError(body.slug);
    if (error) errors.slug = error;
    else value.slug = body.slug as string;
  }

  if (present("name")) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) errors.name = "Enter a name.";
    else if (name.length > categoryLimits.name)
      errors.name = `Use at most ${categoryLimits.name} characters.`;
    else value.name = name;
  }

  if (present("description")) {
    const raw = body.description ?? "";
    if (typeof raw !== "string") errors.description = "Enter text.";
    else if (raw.trim().length > categoryLimits.description)
      errors.description = `Use at most ${categoryLimits.description} characters.`;
    else value.description = raw.trim();
  }

  if (present("hidden")) {
    const raw = body.hidden ?? false;
    if (typeof raw === "boolean") value.hidden = raw;
    else errors.hidden = "Hidden must be on or off.";
  }

  if (present("coverScene")) {
    const raw = body.coverScene ?? "";
    if (raw === "") value.coverScene = null;
    else if (typeof raw === "string" && sceneSlugPattern.test(raw))
      value.coverScene = raw;
    else errors.coverScene = "Pick a scene.";
  }

  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, value };
}
