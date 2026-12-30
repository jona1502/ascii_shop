import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { listForCustomer } from "@/lib/custom-chat";
import {
  customAccountPath,
  customerStatusLabels,
  motifs,
} from "@/lib/custom-order-rules";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Custom orders", robots: noindex };

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

export default async function CustomOrdersPage() {
  const session = await getSession();
  if (!session?.user.emailVerified)
    redirect("/sign-in?next=/account/custom");
  const orders = await listForCustomer(session.user.id);

  return (
    <main className="wrap account-main">
      <h1>Custom orders</h1>
      {orders.length === 0 ? (
        <p className="text-ink-mute">You have no custom orders yet.</p>
      ) : (
        <ul className="max-w-3xl border-t border-line">
          {orders.map((order) => (
            <li key={order.id} className="border-b border-line">
              <Link
                href={customAccountPath(order.id)}
                className="grid gap-1 py-4 hover:bg-surface hover:no-underline sm:px-2"
              >
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">
                    {motifs.find(({ value }) => value === order.motif)?.label}
                  </span>
                  <span className="text-sm text-ink-mute">
                    {date.format(order.createdAt)} ·{" "}
                    {order.locked === "REFUNDED"
                      ? "Refunded"
                      : order.locked
                        ? "Disputed"
                        : customerStatusLabels[order.status]}
                  </span>
                  {order.unread && (
                    <span className="rounded-pill bg-action px-2 py-0.5 text-xs font-medium text-on-action">
                      New message
                    </span>
                  )}
                </span>
                <span className="truncate text-sm text-ink-mute">
                  {order.description}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
