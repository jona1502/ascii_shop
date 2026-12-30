import Link from "next/link";
import { getSession } from "@/lib/auth";
import { customOrderIdOf } from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import { discountText } from "@/lib/discount-rules";
import { canDownload } from "@/lib/order-status";
import { getActiveSignedLinks } from "@/lib/r2";
import { ClearGuestCart } from "@/components/ClearGuestCart";
import { CustomSuccess } from "./custom-success";
import { ResendForm } from "./resend-form";
import { noindex } from "@/lib/seo";
import { isSuccessSessionId } from "@/lib/stripe-mode";

export const metadata = { title: "Order confirmation", robots: noindex };

export const dynamic = "force-dynamic";

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string | string[] }>;
}) {
  const { session_id: sessionId } = await searchParams;
  const validSessionId = isSuccessSessionId(sessionId, process.env);
  const order = validSessionId
    ? await prisma.order.findUnique({
        where: { stripeSessionId: sessionId },
        select: {
          status: true,
          paymentFailedAt: true,
          id: true,
          userId: true,
          mailedAt: true,
          total: true,
          currency: true,
          discount: true,
          codeDiscount: true,
          discountCode: true,
          discountPercent: true,
          items: { select: { scene: true } },
          customOrder: { select: { id: true, userId: true, status: true } },
        },
      })
    : null;
  // Known by its session already before the webhook has stored the order.
  const custom =
    order?.customOrder ??
    (validSessionId
      ? await prisma.customOrder.findUnique({
          where: { stripeSessionId: sessionId },
          select: { id: true, userId: true },
        })
      : null);
  if (
    validSessionId &&
    (custom || order?.items.some(({ scene }) => customOrderIdOf(scene)))
  ) {
    const viewer = await getSession();
    return (
      <CustomSuccess
        sessionId={sessionId}
        paid={
          order !== null &&
          canDownload({ status: order.status, stripeSessionId: sessionId })
        }
        status={order?.status}
        delivered={order?.customOrder?.status === "DELIVERED"}
        customOrderId={
          custom && viewer?.user.id === custom.userId ? custom.id : undefined
        }
        signedIn={Boolean(viewer)}
      />
    );
  }
  const session = order?.userId ? await getSession() : null;
  const ownsOrder = Boolean(
    session?.user.emailVerified && session.user.id === order?.userId,
  );
  const paid =
    validSessionId &&
    order !== null &&
    canDownload({ status: order.status, stripeSessionId: sessionId });
  const unpaid = order?.status === "PENDING";
  const failed = unpaid && Boolean(order.paymentFailedAt);
  const pending = unpaid && !failed;
  const links =
    paid && ownsOrder
      ? await getActiveSignedLinks(order.id).catch(() => null)
      : [];
  const discount = order && (paid || pending) ? discountText(order) : null;
  const money = (cents: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: order?.currency.toUpperCase() ?? "EUR",
    }).format(cents / 100);
  const date = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  });

  return (
    <main className="wrap py-12 lg:py-16">
      {validSessionId && (paid || pending) && (
        <ClearGuestCart sessionId={sessionId} />
      )}
      {validSessionId && (
        <section className="mx-auto max-w-[640px] space-y-4">
          <h1>
            {paid
              ? "Thank you for your order"
              : pending
                ? "Payment pending"
                : failed
                  ? "Payment failed"
                  : "Payment status"}
          </h1>
          {paid ? (
            <p>
              {order.mailedAt
                ? "The download links have been sent by email."
                : "The download links are being sent by email."}
            </p>
          ) : order?.status === "REFUNDED" ? (
            <p>This order has been refunded.</p>
          ) : order?.status === "DISPUTED" ? (
            <p>This payment is disputed. Downloads are paused.</p>
          ) : failed ? (
            <>
              <p>
                The payment did not go through, so this order has no downloads.
                You can add the wallpapers to your cart again and choose another
                way to pay.
              </p>
              <Link className="btn-secondary" href="/">
                Browse wallpapers
              </Link>
            </>
          ) : (
            <>
              <p>
                {pending
                  ? "Your order is placed, but the payment is not confirmed yet. Bank debits, for example, can take several business days. We will email your download links once it is confirmed, so you do not need to pay again."
                  : "Your payment has not been confirmed yet. Reload this page in a moment."}
              </p>
              <Link
                className="btn-secondary"
                href={`/checkout/success?session_id=${encodeURIComponent(sessionId)}`}
              >
                Refresh status
              </Link>
            </>
          )}
          {discount && (
            <p className="break-words text-sm text-ink-mute">
              Total {money(order!.total)}. {discount}, already included:{" "}
              {money(order!.discount!)}.
            </p>
          )}
          {ownsOrder && paid && (
            <>
              <p className="break-words text-sm text-ink-mute">
                Order number {order.id}
              </p>
              {links === null && (
                <p className="text-sm text-danger">
                  Downloads are currently unavailable.
                </p>
              )}
              {links && links.length > 0 && (
                <ul className="divide-y divide-line rounded-md bg-surface px-4">
                  {links.map(({ file, url, expiresAt }) => (
                    <li key={file} className="py-3 text-sm">
                      <a
                        className="block break-all font-mono text-[13px] underline underline-offset-4"
                        href={url}
                      >
                        {file.split("/").at(-1)}
                      </a>
                      <span className="mt-1 block text-ink-mute">
                        Valid until {date.format(expiresAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}
      <section
        className={`mx-auto max-w-[400px] space-y-4 ${validSessionId ? "mt-16 border-t border-line pt-8" : ""}`}
      >
        {validSessionId ? (
          <h2>Request new download links</h2>
        ) : (
          <h1>Request new download links</h1>
        )}
        <p className="text-sm text-ink-mute">
          You can find the order number in your order confirmation.
        </p>
        <ResendForm />
      </section>
    </main>
  );
}
