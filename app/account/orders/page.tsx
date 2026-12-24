import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccountOrders } from "@/lib/account-downloads";
import { accountRefusal, orderReference } from "@/lib/account-library";
import { getSession } from "@/lib/auth";
import { getProductsAnyStatus } from "@/lib/catalog";
import { discountText } from "@/lib/discount-rules";
import { canDownload, hasDownloads, statusLabel } from "@/lib/order-status";
import { noindex } from "@/lib/seo";
import { ResendLinks } from "../downloads";
import { CopyButton } from "./copy-button";

export const metadata = { title: "Orders", robots: noindex };

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});
const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

export default async function OrdersPage() {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/sign-in");

  const orders = await getAccountOrders(session.user.id);
  // Archived scenes keep their names in old orders.
  const products = await getProductsAnyStatus(
    orders.flatMap((order) => order.items.map((item) => item.scene)),
  );

  return (
    <main className="wrap account-main">
      <h1>Orders</h1>
      {orders.length === 0 && (
        <p className="text-ink-mute">You have no orders yet.</p>
      )}
      <ul className="account-orders">
        {orders.map((order) => {
          const downloadable = canDownload(order);
          // Paid, but with a test card before the shop took real payments.
          const testPurchase = !downloadable && hasDownloads(order.status);
          const revoked = order.items.some(
            (item) => accountRefusal(order, item.linkRevoked) === "revoked",
          );
          const items = order.items.map((item) => {
            const product = products.get(item.scene);
            return {
              ...item,
              title: product?.name ?? item.name ?? item.scene,
              pack:
                product?.packages.find((entry) => entry.id === item.package)
                  ?.name ?? item.package,
            };
          });
          return (
            <li key={order.id}>
              <details>
                <summary>
                  <span>{date.format(order.createdAt)}</span>
                  <span className="account-order-scenes">
                    {items.map(({ title }) => title).join(", ")}
                  </span>
                  <span className="tabular-nums">
                    {money.format(order.total / 100)}
                  </span>
                  <span>{statusLabel(order)}</span>
                  <span className="font-mono text-ink-mute">
                    #{orderReference(order.id)}
                  </span>
                </summary>
                <div className="account-order-details">
                  <div className="space-y-2">
                    <p className="text-sm text-ink-mute">Order number</p>
                    <p className="break-all font-mono text-sm">{order.id}</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <CopyButton value={order.id} />
                    </div>
                  </div>
                  <ul className="account-order-items">
                    {items.map((item) => (
                      <li key={item.id}>
                        <span>
                          {item.title} · {item.pack}
                        </span>
                        <span className="tabular-nums">
                          {item.listPrice !== null &&
                            item.listPrice !== item.price && (
                              <s className="mr-2 text-ink-mute">
                                {money.format(item.listPrice / 100)}
                              </s>
                            )}
                          {money.format(item.price / 100)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {order.discount ? (
                    <p className="break-words text-sm text-ink-mute">
                      {discountText(order)}, already included:{" "}
                      {money.format(order.discount / 100)}
                    </p>
                  ) : null}
                  {order.refundedAmount > 0 && (
                    <p className="text-sm text-ink-mute">
                      Refunded: {money.format(order.refundedAmount / 100)}
                    </p>
                  )}
                  {order.status === "PENDING" && (
                    <p className="text-sm text-ink-mute">
                      {order.paymentFailedAt
                        ? "The payment did not go through, so there is nothing to download."
                        : "Your downloads appear here once the payment is confirmed."}
                    </p>
                  )}
                  {testPurchase && (
                    <p className="text-sm text-ink-mute">
                      This was a test purchase without a real payment, so it has
                      no downloads.
                    </p>
                  )}
                  {downloadable && (
                    <>
                      {revoked && (
                        <p className="text-sm text-ink-mute">
                          The downloads of this order are blocked at the moment.
                        </p>
                      )}
                      <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
                        {!revoked && (
                          <Link
                            className="inline-flex min-h-11 items-center text-sm underline"
                            href="/account"
                          >
                            Download in My wallpapers
                          </Link>
                        )}
                        <ResendLinks orderId={order.id} email={order.email} />
                      </div>
                    </>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
