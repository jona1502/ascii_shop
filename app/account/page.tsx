import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { discountText } from "@/lib/discount-rules";
import {
  canDownload,
  hasDownloads,
  statusLabel,
} from "@/lib/order-status";
import { getProductsAnyStatus } from "@/lib/catalog";
import { getActiveSignedLinks } from "@/lib/r2";
import { ResendLinks } from "./downloads";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Account", robots: noindex };

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});
const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

export default async function AccountPage() {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/sign-in");

  const orders = await prisma.order.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: { items: true },
  });
  // Archived scenes keep their names in old orders.
  const products = await getProductsAnyStatus(
    orders.flatMap((order) => order.items.map((item) => item.scene)),
  );

  return (
    <main className="wrap space-y-8 py-12 md:py-24">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <h1>Orders</h1>
        <Link href="/account/settings" className="btn-secondary">
          Settings
        </Link>
      </header>
      {orders.length === 0 && <p>You have no orders yet.</p>}
      {await Promise.all(
        orders.map(async (order) => {
          const downloadable = canDownload(order);
          // Paid, but with a test card before the shop took real payments.
          const testPurchase = !downloadable && hasDownloads(order.status);
          const links = downloadable
            ? await getActiveSignedLinks(order.id).catch(() => null)
            : [];
          return (
            <section
              className="space-y-4 border-t border-line pt-6"
              key={order.id}
            >
              <h2 className="break-all text-lg font-semibold">
                Order {order.id}
              </h2>
              <p className="text-sm text-ink-mute">
                {date.format(order.createdAt)} · {statusLabel(order)}
                <span className="price ml-3 text-ink">
                  {money.format(order.total / 100)}
                </span>
              </p>
              {order.discount ? (
                <p className="break-words text-sm text-ink-mute">
                  {discountText(order)}, already included:{" "}
                  {money.format(order.discount / 100)}
                </p>
              ) : null}
              <ul className="space-y-1">
                {order.items.map((item) => {
                  const product = products.get(item.scene);
                  const pack = product?.packages.find(
                    (entry) => entry.id === item.package,
                  );
                  return (
                    <li key={item.id}>
                      {product?.name ?? item.scene} ·{" "}
                      {pack?.name ?? item.package}
                    </li>
                  );
                })}
              </ul>
              {order.status === "PENDING" && (
                <p className="text-sm text-ink-mute">
                  {order.paymentFailedAt
                    ? "The payment did not go through, so there is nothing to download."
                    : "Your downloads appear here once the payment is confirmed."}
                </p>
              )}
              {testPurchase && (
                <p className="text-sm text-ink-mute">
                  This was a test purchase without a real payment, so it has no
                  downloads.
                </p>
              )}
              {downloadable && (
                <>
                  {links === null ? (
                    <p className="text-sm">
                      Downloads are currently unavailable.
                    </p>
                  ) : links.length === 0 ? (
                    <p className="text-sm">
                      No valid links are available for this order.
                    </p>
                  ) : (
                    <ul className="space-y-2 rounded-md bg-surface p-4 text-sm">
                      {links.map(({ file, url, expiresAt }) => (
                        <li key={url} className="break-words">
                          <a
                            className="inline-block min-h-6 break-all font-mono underline"
                            href={url}
                          >
                            {file.split("/").pop()}
                          </a>
                          <span className="text-ink-mute">
                            {" · Valid until "}
                            {date.format(expiresAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <ResendLinks orderId={order.id} email={order.email} />
                  <p className="text-sm">
                    <Link className="inline-block py-1 underline" href="/install">
                      How to install
                    </Link>
                  </p>
                </>
              )}
            </section>
          );
        }),
      )}
    </main>
  );
}
