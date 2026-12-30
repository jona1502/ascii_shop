import { Prisma } from "@prisma/client";
import type { AuditEntry, AuditClient } from "./admin-action";
import {
  customProductBlocker,
  deleteBlocker,
  liveBlocker,
  moveInOrder,
  parseSceneInput,
  removeFileGuard,
  reservedSceneError,
  slugError,
  variantNotice,
  variantProblems,
  type SceneInput,
} from "./catalog-admin";
import {
  checkUploadedObject,
  confirmOutcome,
  objectKey,
  parseConfirmRequest,
  parseUploadRequest,
} from "./catalog-upload";
import { isSellablePack } from "./catalog-rules";
import { revalidateCatalog } from "./catalog-revalidate";
import { prisma } from "./db";
import {
  deleteObject,
  headObject,
  isStorageConfigured,
  listKeys,
  presignUpload,
  readText,
} from "./r2-admin";
import {
  importKey,
  importName,
  importPrefix,
  importStatus,
  maxDescriptionBytes,
  parseSceneDescription,
} from "./scene-import";

// The catalog admin's database operations. Every mutation writes its audit
// entry in the same transaction. Routes stay thin: they only wrap these in
// adminRoute() and map a Rejection to a JSON error.

type Audit = (entry: AuditEntry, db?: AuditClient) => Promise<void>;
type Tx = Prisma.TransactionClient;

/** A request the admin must fix; becomes a 4xx JSON response. */
export class Rejection extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

/**
 * Runs a service call and turns a Rejection into a JSON error response
 * (`{ error, fields? }`). Anything else is rethrown for adminRoute's 500.
 */
export async function respond<T extends object>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Rejection)
      return Response.json(
        { error: error.message, fields: error.fields },
        { status: error.status },
      );
    throw error;
  }
}

const reject = (message: string, status = 400, field?: string) =>
  new Rejection(message, status, field ? { [field]: message } : undefined);

const sceneSelect = {
  slug: true,
  name: true,
  description: true,
  status: true,
  price: true,
  featured: true,
  sortOrder: true,
  groupName: true,
  variantLabel: true,
  category: { select: { slug: true } },
  primary: { select: { slug: true } },
  _count: { select: { files: true } },
} satisfies Prisma.ProductSelect;

type SceneRow = Prisma.ProductGetPayload<{ select: typeof sceneSelect }>;

/** The editable fields of a scene, as stored in audit entries. */
function snapshot(row: SceneRow) {
  return {
    name: row.name,
    description: row.description,
    category: row.category.slug,
    status: row.status,
    price: row.price,
    featured: row.featured,
    sortOrder: row.sortOrder,
    groupName: row.groupName,
    variantLabel: row.variantLabel,
    primary: row.primary?.slug ?? null,
  };
}

async function variantLinks(tx: Tx) {
  const rows = await tx.product.findMany({
    select: {
      slug: true,
      variantLabel: true,
      primary: { select: { slug: true } },
    },
  });
  return rows.map((row) => ({
    slug: row.slug,
    variantLabel: row.variantLabel,
    primary: row.primary?.slug ?? null,
  }));
}

async function resolveCategory(tx: Tx, slug: string) {
  const category = await tx.category.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (!category) throw reject(noCategory, 400, "category");
  return category.id;
}

const noCategory = "This category does not exist.";

/** Rethrows, as a field error if the category was deleted since the lookup. */
function categoryGone(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003" &&
    // The key that names the constraint differs between Prisma versions.
    JSON.stringify(error.meta ?? {}).includes("categoryId")
  )
    throw reject(noCategory, 400, "category");
  throw error;
}

async function resolvePrimary(tx: Tx, slug: string | null) {
  if (slug === null) return null;
  const primary = await tx.product.findUnique({
    where: { slug },
    select: { id: true, customOrderId: true },
  });
  if (!primary) throw reject("The primary scene was not found.", 400, "primary");
  if (primary.customOrderId)
    throw reject(
      "The private package of a custom order cannot have variants.",
      400,
      "primary",
    );
  return primary.id;
}

/** Form field a variant problem belongs to. */
const variantField = (problem: string) =>
  /label/i.test(problem) ? "variantLabel" : "primary";

function parsed<T>(
  result:
    | { ok: true; value: T }
    | { ok: false; errors: Record<string, string> },
) {
  if (result.ok) return result.value;
  throw new Rejection(Object.values(result.errors)[0], 400, result.errors);
}

function failOn(error: unknown, fields: Record<string, string>): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  )
    throw new Rejection(Object.values(fields)[0], 409, fields);
  categoryGone(error);
}

const slugTaken = "A scene with this slug already exists.";

/**
 * Checks a new scene against the database and writes it. `fileKeys` are the
 * files the caller writes in the same transaction; they count for LIVE.
 */
async function insertScene(tx: Tx, input: SceneInput, fileKeys: string[] = []) {
  const reserved = reservedSceneError(input.slug);
  if (reserved) throw reject(reserved, 400, "slug");
  if (await tx.product.findUnique({ where: { slug: input.slug } }))
    throw reject(slugTaken, 409, "slug");
  const categoryId = await resolveCategory(tx, input.category);
  const problem = variantProblems(
    { slug: input.slug, primary: input.primary, variantLabel: input.variantLabel },
    await variantLinks(tx),
  );
  if (problem) throw reject(problem, 400, variantField(problem));
  const blocked = liveBlocker(input.status, {
    fileCount: fileKeys.length,
    sellable: isSellablePack({ price: input.price, files: fileKeys }),
  });
  if (blocked) throw reject(blocked, 400, "status");
  const sortOrder =
    input.sortOrder ??
    ((await tx.product.aggregate({ _max: { sortOrder: true } }))._max
      .sortOrder ?? -1) + 1;
  return tx.product.create({
    data: {
      slug: input.slug,
      name: input.name,
      description: input.description,
      categoryId,
      status: input.status,
      price: input.price,
      featured: input.featured,
      sortOrder,
      groupName: input.groupName,
      variantLabel: input.variantLabel,
      primaryId: await resolvePrimary(tx, input.primary),
    },
    select: { ...sceneSelect, id: true },
  });
}

export async function createScene(body: Record<string, unknown>, audit: Audit) {
  const input = parsed(parseSceneInput(body, "create")) as SceneInput;
  try {
    await prisma.$transaction(async (tx) => {
      const created = await insertScene(tx, input);
      await audit(
        {
          action: "catalog.scene.create",
          targetType: "Product",
          targetId: created.slug,
          after: snapshot(created),
        },
        tx,
      );
    });
  } catch (error) {
    failOn(error, { slug: slugTaken });
  }
  revalidateScene(input.slug, input.primary);
  return { slug: input.slug };
}

function revalidateScene(...slugs: (string | null | undefined)[]) {
  // A variant's page lives on its primary scene: refresh both.
  for (const slug of new Set(slugs)) if (slug) revalidateCatalog(slug);
}

export async function updateScene(
  slug: string,
  body: Record<string, unknown>,
  audit: Audit,
) {
  const patch = parsed(parseSceneInput(body, "update"));
  const touched = Object.keys(patch) as (keyof typeof patch)[];
  const touchedSlugs: (string | null)[] = [slug];
  let notice: string | null = null;
  const write = async (tx: Tx) => {
    const current = await tx.product.findUnique({
      where: { slug },
      select: { ...sceneSelect, customOrderId: true },
    });
    if (!current) throw reject("Scene not found.", 404);
    touchedSlugs.push(current.primary?.slug ?? null);
    if (!touched.length) return;

    const before = snapshot(current);
    const next = { ...before, ...patch, sortOrder: patch.sortOrder ?? before.sortOrder };

    if (current.customOrderId) {
      const blocked = customProductBlocker({ ...next, slug });
      if (blocked) throw reject(blocked.message, 400, blocked.field);
    }

    const data: Prisma.ProductUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.price !== undefined) data.price = patch.price;
    if (patch.featured !== undefined) data.featured = patch.featured;
    if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder;
    if (patch.groupName !== undefined) data.groupName = patch.groupName;
    if (patch.variantLabel !== undefined) data.variantLabel = patch.variantLabel;
    if (patch.category !== undefined)
      data.category = { connect: { id: await resolveCategory(tx, patch.category) } };

    if (touched.includes("primary") || touched.includes("variantLabel")) {
      const problem = variantProblems(
        { slug, primary: next.primary, variantLabel: next.variantLabel },
        await variantLinks(tx),
      );
      if (problem) throw reject(problem, 400, variantField(problem));
    }
    if (patch.primary !== undefined) {
      const primaryId = await resolvePrimary(tx, patch.primary);
      data.primary = primaryId ? { connect: { id: primaryId } } : { disconnect: true };
      touchedSlugs.push(patch.primary);
    }

    if (touched.includes("status") || touched.includes("price")) {
      const files = await tx.productFile.findMany({
        where: { product: { slug } },
        select: { key: true },
      });
      const blocked = liveBlocker(next.status, {
        fileCount: files.length,
        sellable: isSellablePack({
          price: next.price,
          files: files.map((file) => file.key),
        }),
      });
      if (blocked)
        throw reject(blocked, 400, touched.includes("status") ? "status" : "price");
    }

    const updated = await tx.product.update({
      where: { slug },
      data,
      select: sceneSelect,
    });
    if (touched.includes("status") || touched.includes("primary")) {
      const rows = await tx.product.findUnique({
        where: { slug },
        select: {
          status: true,
          primary: { select: { status: true } },
          variants: { select: { status: true } },
        },
      });
      if (rows)
        notice = variantNotice({
          status: rows.status,
          primaryStatus: rows.primary?.status ?? null,
          variantStatuses: rows.variants.map((variant) => variant.status),
        });
    }
    const after = snapshot(updated);
    const keys = Object.keys(after) as (keyof typeof after)[];
    const changed = keys.filter((key) => before[key] !== after[key]);
    if (!changed.length) return;
    await audit(
      {
        action: "catalog.scene.update",
        targetType: "Product",
        targetId: slug,
        before: Object.fromEntries(changed.map((key) => [key, before[key]])),
        after: Object.fromEntries(changed.map((key) => [key, after[key]])),
      },
      tx,
    );
  };
  await prisma.$transaction(write).catch(categoryGone);
  revalidateScene(...touchedSlugs);
  return { slug, notice };
}

export async function deleteScene(slug: string, audit: Audit) {
  let primary: string | null = null;
  await prisma.$transaction(async (tx) => {
    const row = await tx.product.findUnique({
      where: { slug },
      select: {
        ...sceneSelect,
        files: { select: { key: true } },
        _count: { select: { files: true, variants: true } },
      },
    });
    if (!row) throw reject("Scene not found.", 404);
    primary = row.primary?.slug ?? null;
    const orderCount = await tx.orderItem.count({ where: { scene: slug } });
    const blocked = deleteBlocker({
      orderCount,
      variantCount: row._count.variants,
      status: row.status,
    });
    if (blocked) throw reject(blocked, 409);
    await tx.product.delete({ where: { slug } });
    await audit(
      {
        action: "catalog.scene.delete",
        targetType: "Product",
        targetId: slug,
        before: { ...snapshot(row), files: row.files.map((file) => file.key) },
      },
      tx,
    );
  });
  revalidateScene(slug, primary);
  return { slug };
}

export async function reorderScene(
  body: Record<string, unknown>,
  audit: Audit,
) {
  const { slug, direction } = body;
  if (typeof slug !== "string" || (direction !== "up" && direction !== "down"))
    throw reject("Invalid request.");
  await prisma.$transaction(async (tx) => {
    const rows = await tx.product.findMany({
      select: { slug: true, sortOrder: true },
    });
    if (!rows.some((row) => row.slug === slug))
      throw reject("Scene not found.", 404);
    const changes = moveInOrder(rows, slug, direction);
    if (!changes.length) return;
    for (const change of changes)
      await tx.product.update({
        where: { slug: change.slug },
        data: { sortOrder: change.sortOrder },
      });
    const old = new Map(rows.map((row) => [row.slug, row.sortOrder]));
    await audit(
      {
        action: "catalog.scene.reorder",
        targetType: "Product",
        targetId: slug,
        before: Object.fromEntries(changes.map((c) => [c.slug, old.get(c.slug) ?? null])),
        after: Object.fromEntries(changes.map((c) => [c.slug, c.sortOrder])),
      },
      tx,
    );
  });
  revalidateCatalog();
  return { slug };
}

async function sceneForFiles(slug: string) {
  const scene = await prisma.product.findUnique({
    where: { slug },
    select: { id: true, slug: true, status: true },
  });
  if (!scene) throw reject("Scene not found.", 404);
  return scene;
}

const notConfigured = () =>
  reject("File storage is not configured on this server.", 503);

/** Step 1 of an upload: validates the file and returns a URL for the browser to PUT to. */
export async function createUploadUrl(body: Record<string, unknown>) {
  const result = parseUploadRequest(body);
  if (!result.ok) throw reject(result.error);
  const { slug, key, contentType, size } = result.value;
  await sceneForFiles(slug);
  if (!isStorageConfigured()) throw notConfigured();
  const url = await presignUpload(objectKey(slug, key), contentType, size);
  if (!url) throw notConfigured();
  return { url, key, headers: { "Content-Type": contentType } };
}

/** Step 2: the browser finished; check the object and register the file. */
export async function confirmUpload(body: Record<string, unknown>, audit: Audit) {
  const result = parseConfirmRequest(body);
  if (!result.ok) throw reject(result.error);
  const { slug, key } = result.value;
  const scene = await sceneForFiles(slug);
  if (!isStorageConfigured()) throw notConfigured();
  const path = objectKey(slug, key);
  const head = await headObject(path);
  const outcome = confirmOutcome(key, head);
  if (!outcome.ok || head.state !== "present")
    throw reject(
      outcome.ok ? "Storage could not be checked. Try again." : outcome.message,
      outcome.ok ? 502 : outcome.status,
    );
  const replaced = await prisma.$transaction(async (tx) => {
    const last = await tx.productFile.aggregate({
      where: { productId: scene.id },
      _max: { sortOrder: true },
    });
    // ON CONFLICT DO NOTHING: two confirms for the same key at once cannot
    // fail with a unique violation. Zero rows created means it was a replace.
    const { count } = await tx.productFile.createMany({
      data: [
        {
          productId: scene.id,
          key,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
        },
      ],
      skipDuplicates: true,
    });
    await audit(
      {
        action: count ? "catalog.file.add" : "catalog.file.replace",
        targetType: "Product",
        targetId: slug,
        after: { key, size: head.size ?? null, contentType: head.contentType ?? null },
      },
      tx,
    );
    return count === 0;
  });
  revalidateCatalog(slug);
  return { key, replaced };
}

export async function removeFile(body: Record<string, unknown>, audit: Audit) {
  const result = parseConfirmRequest(body);
  if (!result.ok) throw reject(result.error);
  for (const flag of ["deleteObject", "confirmSold"])
    if (body[flag] !== undefined && typeof body[flag] !== "boolean")
      throw reject("Invalid request.");
  const wantsObjectDeleted = body.deleteObject === true;
  const confirmSold = body.confirmSold === true;
  const { slug, key } = result.value;
  // Everything the decision depends on is read inside the transaction.
  const orderCount = await prisma.$transaction(async (tx) => {
    const scene = await tx.product.findUnique({
      where: { slug },
      select: { id: true, status: true, _count: { select: { files: true } } },
    });
    if (!scene) throw reject("Scene not found.", 404);
    const orderCount = await tx.orderItem.count({ where: { scene: slug } });
    const blocked = removeFileGuard({
      status: scene.status,
      fileCount: scene._count.files,
      orderCount,
      confirmSold,
      deleteObject: wantsObjectDeleted,
    });
    if (blocked) throw reject(blocked.message, blocked.status);
    const removed = await tx.productFile.deleteMany({
      where: { productId: scene.id, key },
    });
    if (!removed.count) throw reject("File not found.", 404);
    await audit(
      {
        action: "catalog.file.remove",
        targetType: "Product",
        targetId: slug,
        before: { key },
        after: {
          objectDeleteRequested: wantsObjectDeleted,
          sold: orderCount > 0,
          confirmSold,
        },
      },
      tx,
    );
    return orderCount;
  });
  const objectDeleted = wantsObjectDeleted
    ? await deleteObject(objectKey(slug, key))
    : false;
  // The first entry records the request; this one records what happened.
  if (wantsObjectDeleted)
    await audit({
      action: "catalog.file.object-delete",
      targetType: "Product",
      targetId: slug,
      before: { key },
      after: { objectDeleted },
    });
  revalidateCatalog(slug);
  return { key, objectDeleted, soldBefore: orderCount > 0 };
}

// Scenes the upload command left in storage (see lib/scene-import.ts).

/** Time for the whole listing: the catalog page must not wait on storage. */
const listTimeout = 3000;
/** How long the import may take to read the description. */
const readTimeout = 8000;
/** Descriptions read per page view. */
const maxNewScenes = 50;

export type NewScene = { slug: string } & (
  | { name: string; category: string; price: number; fileCount: number }
  | { reason: string }
);

async function readDescription(slug: string, signal: AbortSignal) {
  const object = await readText(importKey(slug), maxDescriptionBytes, signal);
  if (object.state === "present")
    return parseSceneDescription(object.text, slug);
  const [reason, status] = {
    missing: ["There is no description for this scene in storage.", 404],
    "too-large": ["The description is too large.", 422],
    error: ["The description could not be read from storage.", 502],
  }[object.state] as [string, number];
  return { ok: false as const, reason, status };
}

/**
 * Descriptions whose scene is not in the database yet. Null when storage is
 * not configured; `failed` when it could not be listed.
 */
export async function listNewScenes() {
  if (!isStorageConfigured()) return null;
  const signal = AbortSignal.timeout(listTimeout);
  const listing = await listKeys(importPrefix, signal);
  if (!listing) return { failed: true as const };
  const names = listing.keys.flatMap((key) => importName(key) ?? []);
  if (!names.length)
    return { failed: false as const, scenes: [], more: listing.truncated };
  const [existing, categories] = await Promise.all([
    prisma.product.findMany({
      where: { slug: { in: names } },
      select: { slug: true },
    }),
    prisma.category.findMany({ select: { slug: true, name: true } }),
  ]);
  const taken = new Set(existing.map((scene) => scene.slug));
  const categoryNames = new Map(categories.map((c) => [c.slug, c.name]));
  const fresh = names.filter((slug) => !taken.has(slug));
  const scenes = await Promise.all(
    fresh.slice(0, maxNewScenes).map(async (slug): Promise<NewScene> => {
      const result = await readDescription(slug, signal);
      if (!result.ok) return { slug, reason: result.reason };
      const category = categoryNames.get(result.scene.category);
      if (category === undefined) return { slug, reason: noCategory };
      const { name, price } = result.scene;
      return { slug, name, category, price, fileCount: result.files.length };
    }),
  );
  return {
    failed: false as const,
    scenes,
    more: listing.truncated || fresh.length > maxNewScenes,
  };
}

/**
 * Creates a scene with its files from the description in storage: a draft, or
 * live right away with `publish: true`. The client only sends the slug and
 * that flag; all scene data comes from the description.
 */
export async function importScene(
  body: Record<string, unknown>,
  audit: Audit,
) {
  const slug = body.slug;
  if (typeof slug !== "string" || slugError(slug) !== null)
    throw reject("Invalid scene.");
  const status = importStatus(body.publish);
  if (!status) throw reject("Invalid request.");
  if (!isStorageConfigured()) throw notConfigured();
  if (await prisma.product.findUnique({ where: { slug } }))
    throw reject(slugTaken, 409);
  const description = await readDescription(
    slug,
    AbortSignal.timeout(readTimeout),
  );
  if (!description.ok)
    throw reject(
      description.reason,
      "status" in description ? description.status : 422,
    );
  const { scene, files } = description;

  const problems = await Promise.all(
    files.map(async ({ name, size }) => {
      const head = await headObject(objectKey(slug, name));
      if (head.state === "missing")
        return { status: 409, message: `${name} is missing in storage.` };
      if (head.state !== "present")
        return { status: 502, message: "Storage could not be checked. Try again." };
      if (head.size !== size)
        return {
          status: 422,
          message: `${name} has a different size in storage than described.`,
        };
      const problem = checkUploadedObject(name, head);
      return problem ? { status: 422, message: `${name}: ${problem}` } : null;
    }),
  );
  const problem = problems.find((entry) => entry !== null);
  if (problem) throw reject(problem.message, problem.status);

  try {
    await prisma.$transaction(async (tx) => {
      const created = await insertScene(
        tx,
        { ...scene, status },
        files.map(({ name }) => name),
      );
      await tx.productFile.createMany({
        data: files.map(({ name }, sortOrder) => ({
          productId: created.id,
          key: name,
          sortOrder,
        })),
      });
      await audit(
        {
          action: "catalog.scene.create",
          targetType: "Product",
          targetId: slug,
          after: {
            ...snapshot(created),
            files: files.map(({ name }) => name),
            importedFrom: importKey(slug),
          },
        },
        tx,
      );
    });
  } catch (error) {
    failOn(error, { slug: slugTaken });
  }
  revalidateScene(slug);
  return { slug };
}
