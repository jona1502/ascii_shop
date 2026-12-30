import Link from "next/link";
import { customAccountPath } from "@/lib/custom-order-rules";

/**
 * The return from the payment of a custom order. There is nothing to download
 * yet, and the webhook may still be on its way.
 */
export function CustomSuccess({
  sessionId,
  paid,
  status,
  delivered,
  customOrderId,
  signedIn,
}: {
  sessionId: string;
  paid: boolean;
  status?: string;
  delivered: boolean;
  /** Only for the owner: the chat of this order. */
  customOrderId?: string;
  signedIn: boolean;
}) {
  const next = customOrderId
    ? customAccountPath(customOrderId)
    : "/account/orders";
  return (
    <main className="wrap py-12 lg:py-16">
      <section className="mx-auto max-w-[640px] space-y-4">
        <h1>{paid ? "Thank you for your order" : "Payment status"}</h1>
        {paid && delivered ? (
          <p>
            Your wallpaper has been delivered. Find the files in{" "}
            <Link className="underline" href="/account">
              My wallpapers
            </Link>
            .
          </p>
        ) : paid ? (
          <p>
            Your payment arrived. There is nothing to download yet: we talk
            about your wallpaper with you in your account, and a confirmation is
            on its way by email.
          </p>
        ) : status === "REFUNDED" ? (
          <p>This order has been refunded.</p>
        ) : status === "DISPUTED" ? (
          <p>This payment is disputed. The order is paused.</p>
        ) : (
          <>
            <p>
              Your payment is being confirmed, which usually takes a few
              seconds. You do not need to pay again.
            </p>
            <Link
              className="btn-secondary"
              href={`/checkout/success?session_id=${encodeURIComponent(sessionId)}`}
            >
              Refresh status
            </Link>
          </>
        )}
        {paid &&
          (signedIn ? (
            <Link className="btn" href={next}>
              {customOrderId ? "Open your custom order" : "Open your orders"}
            </Link>
          ) : (
            <Link
              className="btn"
              href={`/sign-in?next=${encodeURIComponent("/account/orders")}`}
            >
              Sign in to your order
            </Link>
          ))}
      </section>
    </main>
  );
}
