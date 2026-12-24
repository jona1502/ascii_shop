// Pure mapping from the JSON catalog in content/products to database rows.
// No `@/` imports and no Prisma value imports: the tests load this file
// directly and the seed script runs it without a bundler.

const fileKeyPattern = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * A file name below `<slug>/` in the private bucket: letters, digits, dot,
 * underscore and hyphen only, so a key can never leave the scene folder.
 */
export function isValidFileKey(key: unknown): key is string {
  return (
    typeof key === "string" &&
    fileKeyPattern.test(key) &&
    !key.includes("..") &&
    key !== "."
  );
}

export type ProductStatus = "DRAFT" | "COMING_SOON" | "LIVE" | "ARCHIVED";

/** A scene as stored in content/products/*.json. */
export type SeedScene = {
  slug: string;
  name: string;
  description: string;
  category: string;
  available: boolean;
  /** Imported as a draft, so not shown in the shop at all. */
  draft?: boolean;
  /** Shown in the home page's Popular list and as the hero target. */
  featured?: boolean;
  packages: { id: string; name: string; price: number; files: string[] }[];
  groupName?: string;
  variants?: { slug: string; label: string }[];
  variantOf?: string;
};

export type CategoryRow = {
  slug: string;
  name: string;
  sortOrder: number;
  coverScene: string | null;
};

export type ProductRow = {
  slug: string;
  name: string;
  description: string;
  /** Category slug. */
  category: string;
  status: ProductStatus;
  /** Price of the wallpaper pack in cents. */
  price: number;
  currency: string;
  groupName: string | null;
  /** Slug of the primary scene of the variant group, if this is not it. */
  variantOf: string | null;
  variantLabel: string | null;
  sortOrder: number;
  featured: boolean;
  /** File names below `<slug>/` in the private bucket, in pack order. */
  files: string[];
};

export type ImportedCatalog = {
  categories: CategoryRow[];
  products: ProductRow[];
};

/**
 * Maps the JSON scenes to rows. `categoryNames` maps category slug to display
 * name and also fixes the category order, `covers` to the scene shown for it.
 * Scene order becomes the sort order.
 * Throws for scenes the shop could not sell correctly.
 */
export function importCatalog(
  scenes: readonly SeedScene[],
  categoryNames: Readonly<Record<string, string>>,
  covers: Readonly<Record<string, string>> = {},
): ImportedCatalog {
  const bySlug = new Map<string, SeedScene>();
  for (const scene of scenes) {
    if (bySlug.has(scene.slug))
      throw new Error("Duplicate scene: " + scene.slug);
    bySlug.set(scene.slug, scene);
  }

  const categories = Object.entries(categoryNames).map(
    ([slug, name], sortOrder): CategoryRow => ({
      slug,
      name,
      sortOrder,
      coverScene: covers[slug] ?? null,
    }),
  );

  const products = scenes.map((scene, sortOrder): ProductRow => {
    if (!Object.hasOwn(categoryNames, scene.category))
      throw new Error(`Unknown category: ${scene.category} (${scene.slug})`);
    if (scene.packages.length !== 1)
      throw new Error("Exactly one package required: " + scene.slug);
    const [pack] = scene.packages;
    if (pack.id !== "komplett")
      throw new Error(`Unknown package: ${pack.id} (${scene.slug})`);
    if (!Number.isSafeInteger(pack.price) || pack.price <= 0)
      throw new Error("Invalid price: " + scene.slug);
    for (const file of pack.files)
      if (!isValidFileKey(file))
        throw new Error(`Invalid file key: ${file} (${scene.slug})`);

    for (const { slug } of scene.variants ?? [])
      if (!bySlug.has(slug))
        throw new Error(`Unknown variant: ${slug} (${scene.slug})`);
    let primary = scene;
    if (scene.variantOf) {
      const found = bySlug.get(scene.variantOf);
      if (!found)
        throw new Error(`Unknown variant group: ${scene.variantOf} (${scene.slug})`);
      primary = found;
    }
    const label = primary.variants?.find(({ slug }) => slug === scene.slug)
      ?.label;
    if (scene.variantOf && label === undefined)
      throw new Error(
        `Variant missing in its group: ${scene.slug} (${scene.variantOf})`,
      );

    return {
      slug: scene.slug,
      name: scene.name,
      description: scene.description,
      category: scene.category,
      status: scene.draft ? "DRAFT" : scene.available ? "LIVE" : "COMING_SOON",
      price: pack.price,
      currency: "eur",
      groupName: scene.groupName ?? null,
      variantOf: scene.variantOf ?? null,
      variantLabel: label ?? null,
      sortOrder,
      featured: scene.featured === true,
      files: [...pack.files],
    };
  });

  return { categories, products };
}
