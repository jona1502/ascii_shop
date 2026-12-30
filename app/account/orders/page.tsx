import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccountOrders } from "@/lib/account-downloads";
import { accountRefusal, orderReference } from "@/lib/account-library";
import { getSession } from "@/lib/auth";
import { getProductsAnyStatus } from "@/lib/catalog";
import { chatLock } from "@/lib/custom-chat";
import {
  customAccountPath,
  customOrderIdOf,
  customStatusLabels,
  isCustomSale,
  motifs,
  screens,
} from "@/lib/custom-order-rules";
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
          const released = canDownload(order);
          // The files of a custom order are in its chat.
          const custom = isCustomSale(order.items);
          const downloadable = released && !custom;
          // Paid, but with a test card before the shop took real payments.
          const testPurchase = !released && hasDownloads(order.status);
          const revoked = order.items.some(
            (item) => accountRefusal(order, item.linkRevoked) === "revoked",
          );
          const items = order.items.map((item) => {
            const product = products.get(item.scene);
            return {
              ...item,
              title: product?.name ?? item.name ?? item.scene,
              // A custom wallpaper has no package to name.
              pack: customOrderIdOf(item.scene)
                ? null
                : (product?.packages.find((entry) => entry.id === item.package)
                    ?.name ?? item.package),
            };
          });
          const brief = order.customOrder;
          // Given back or disputed: nothing is being worked on.
          const locked = chatLock(order);
          // Open while there is something to do or to read.
          const open = Boolean(
            brief &&
              (brief.unread || (!locked && brief.status !== "DELIVERED")),
          );
          return (
            <li key={order.id}>
              <details open={open}>
                <summary>
                  <span>{date.format(order.createdAt)}</span>
                  <span className="account-order-scenes">
                    {items.map(({ title }) => title).join(", ")}
                  </span>
                  <span className="tabular-nums">
                    {money.format(order.total / 100)}
                  </span>
                  <span>{statusLabel(order)}</span>
                  {brief?.unread && (
                    <span className="rounded-pill bg-action px-2 py-0.5 text-xs font-medium text-on-action">
                      New message
                    </span>
                  )}
                  <span className="font-mono text-ink-mute">
                    #{orderReference(order.id)}
                  </span>
                </summary>
                <div className="account-order-details">
                  <div>
                    <p className="text-sm text-ink-mute">Order number</p>
                    <p className="break-all font-mono text-sm">{order.id}</p>
                    <CopyButton value={order.id} />
                  </div>
                  <div>
                    <ul className="account-order-items">
                      {items.map((item) => (
                        <li key={item.id}>
                          <span>
                            {item.title}
                            {item.pack && ` · ${item.pack}`}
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
                    {brief && (
                      <>
                        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] justify-self-stretch gap-x-6 gap-y-1 text-sm">
                          <dt className="text-ink-mute">Motif</dt>
                          <dd>
                            {
                              motifs.find(({ value }) => value === brief.motif)
                                ?.label
                            }
                          </dd>
                          <dt className="text-ink-mute">Screen</dt>
                          <dd>
                            {
                              screens.find(
                                ({ value }) => value === brief.screen,
                              )?.label
                            }
                          </dd>
                          <dt className="text-ink-mute">
                            {locked ? "Payment" : "Work status"}
                          </dt>
                          <dd>
                            {locked
                              ? statusLabel(order)
                              : customStatusLabels[brief.status]}
                          </dd>
                          <dt className="text-ink-mute">Your brief</dt>
                          <dd className="wrap-anywhere whitespace-pre-wrap">
                            {brief.description}
                          </dd>
                        </dl>
                        <Link
                          className="btn-secondary"
                          href={customAccountPath(brief.id)}
                        >
                          Open the chat
                        </Link>
                      </>
                    )}
                    {testPurchase && (
                      <p className="text-sm text-ink-mute">
                        This was a test purchase without a real payment, so it has
                        no downloads.
                      </p>
                    )}
                    {downloadable && revoked && (
                      <p className="text-sm text-ink-mute">
                        The downloads of this order are blocked at the moment.
                      </p>
                    )}
                  </div>
                  {downloadable && (
                    <div>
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
