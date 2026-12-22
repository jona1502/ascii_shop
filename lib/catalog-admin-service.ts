import { Prisma } from "@prisma/client";
import type { AuditEntry, AuditClient } from "./admin-action";
import {
  deleteBlocker,
  liveBlocker,
  moveInOrder,
  parseSceneInput,
  removeFileGuard,
  variantNotice,
  variantProblems,
  type SceneInput,
} from "./catalog-admin";
import {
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
  presignUpload,
} from "./r2-admin";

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
    select: { id: true },
  });
  if (!primary) throw reject("The primary scene was not found.", 400, "primary");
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

export async function createScene(body: Record<string, unknown>, audit: Audit) {
  const input = parsed(parseSceneInput(body, "create")) as SceneInput;
  try {
    await prisma.$transaction(async (tx) => {
      if (await tx.product.findUnique({ where: { slug: input.slug } }))
        throw reject("A scene with this slug already exists.", 409, "slug");
      const categoryId = await resolveCategory(tx, input.category);
      const problem = variantProblems(
        { slug: input.slug, primary: input.primary, variantLabel: input.variantLabel },
        await variantLinks(tx),
      );
      if (problem) throw reject(problem, 400, variantField(problem));
      // A new scene has no files yet, so it cannot be live.
      const blocked = liveBlocker(input.status, {
        fileCount: 0,
        sellable: isSellablePack({ price: input.price, files: [] }),
      });
      if (blocked) throw reject(blocked, 400, "status");
      const sortOrder =
        input.sortOrder ??
        ((await tx.product.aggregate({ _max: { sortOrder: true } }))._max
          .sortOrder ?? -1) + 1;
      const created = await tx.product.create({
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
        select: sceneSelect,
      });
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
    failOn(error, { slug: "A scene with this slug already exists." });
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
      select: sceneSelect,
    });
    if (!current) throw reject("Scene not found.", 404);
    touchedSlugs.push(current.primary?.slug ?? null);
    if (!touched.length) return;

    const before = snapshot(current);
    const next = { ...before, ...patch, sortOrder: patch.sortOrder ?? before.sortOrder };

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
