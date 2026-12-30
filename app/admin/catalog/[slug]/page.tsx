import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SceneDanger } from "@/components/admin-scene-danger";
import { SceneFiles, type FileRow } from "@/components/admin-scene-files";
import { SceneForm } from "@/components/admin-scene-form";
import { requireAdmin } from "@/lib/admin";
import { targetHistoryHref } from "@/lib/audit-rules";
import {
  deleteBlocker,
  formatEuroInput,
  slugError,
  statusLabels,
} from "@/lib/catalog-admin";
import { prisma } from "@/lib/db";
import { headObject, isStorageConfigured } from "@/lib/r2-admin";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "Admin · Edit scene" };

/** The pack of a custom order: managed by its delivery, never published. */
function PrivateScene({
  name,
  slug,
  customOrderId,
  files,
}: {
  name: string;
  slug: string;
  customOrderId: string;
  files: string[];
}) {
  return (
    <main className="space-y-6">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          <Link href="/admin/catalog" className="inline-block py-1">
            &gt; catalog
          </Link>
        </p>
        <h1>{name}</h1>
        <p className="break-all font-mono text-sm text-ink-mute">{slug}</p>
      </header>
      <p className="max-w-prose">
        Private package of a custom order. It is never for sale and not shown in
        the shop.{" "}
        <Link href={`/admin/custom/${customOrderId}`} className="underline">
          Open the custom order
        </Link>
      </p>
      <ul className="space-y-1 font-mono text-sm">
        {files.map((file) => (
          <li key={file} className="break-all">
            {file}
          </li>
        ))}
      </ul>
    </main>
  );
}

export default async function EditScenePage({ params }: Props) {
  await requireAdmin();
  const { slug } = await params;
  if (slugError(slug) !== null) notFound();

  const scene = await prisma.product.findUnique({
    where: { slug },
    include: {
      category: { select: { slug: true } },
      primary: { select: { slug: true } },
      files: { orderBy: [{ sortOrder: "asc" }, { key: "asc" }] },
      _count: { select: { variants: true } },
    },
  });
  if (!scene) notFound();
  if (scene.customOrderId)
    return (
      <PrivateScene
        name={scene.name}
        slug={slug}
        customOrderId={scene.customOrderId}
        files={scene.files.map((file) => file.key)}
      />
    );

  const configured = isStorageConfigured();
  const [categories, primaries, orderCount, states] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { slug: true, name: true },
    }),
    // One level of variants: a scene with variants of its own stays a primary.
    scene._count.variants
      ? []
      : prisma.product.findMany({
          where: {
            primaryId: null,
            customOrderId: null,
            slug: { not: slug },
          },
          orderBy: { sortOrder: "asc" },
          select: { slug: true, name: true },
        }),
    prisma.orderItem.count({ where: { scene: slug } }),
    Promise.all(scene.files.map((file) => headObject(`${slug}/${file.key}`))),
  ]);

  const files = scene.files.map((file, index): FileRow => {
    const state = states[index];
    return state.state === "present"
      ? { key: file.key, state: "present", size: state.size }
      : { key: file.key, state: state.state };
  });

  return (
    <main className="space-y-12">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          <Link href="/admin/catalog" className="inline-block py-1">
            &gt; catalog
          </Link>
        </p>
        <h1>{scene.name}</h1>
        <p className="text-sm text-ink-mute">
          {statusLabels[scene.status]}
          {orderCount > 0 &&
            ` · ${orderCount} ${orderCount === 1 ? "order" : "orders"}`}
          {scene.status === "LIVE" && (
            <>
              {" · "}
              <Link href={`/product/${slug}`}>View in shop</Link>
            </>
          )}
          {" · "}
          <Link
            href={targetHistoryHref("Product", slug)}
            className="inline-block py-1"
          >
            Audit log
          </Link>
        </p>
        {scene._count.variants > 0 && scene.status !== "LIVE" && (
          <p className="text-sm text-ink-mute">
            This scene has variants. They are hidden in the shop while it is
            not visible.
          </p>
        )}
      </header>

      <SceneForm
        mode="edit"
        initial={{
          slug,
          name: scene.name,
          description: scene.description,
          category: scene.category.slug,
          price: formatEuroInput(scene.price),
          status: scene.status,
          featured: scene.featured,
          sortOrder: String(scene.sortOrder),
          groupName: scene.groupName ?? "",
          variantLabel: scene.variantLabel ?? "",
          primary: scene.primary?.slug ?? "",
        }}
        categories={categories}
        primaries={primaries}
        fileCount={scene.files.length}
      />
      <SceneFiles
        slug={slug}
        files={files}
        storageConfigured={configured}
        hasOrders={orderCount > 0}
      />
      <SceneDanger
        slug={slug}
        archived={scene.status === "ARCHIVED"}
        deleteBlocker={deleteBlocker({
          orderCount,
          variantCount: scene._count.variants,
          status: scene.status,
        })}
      />
    </main>
  );
}
