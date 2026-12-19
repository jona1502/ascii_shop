import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getActiveSignedLinks } from "@/lib/r2";
import { ClearGuestCart } from "@/components/ClearGuestCart";
import { ResendForm } from "./resend-form";

export const dynamic = "force-dynamic";

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string | string[] }>;
}) {
  const { session_id: sessionId } = await searchParams;
  const validSessionId =
    typeof sessionId === "string" &&
    /^cs_test_[a-z0-9_]{1,200}$/i.test(sessionId);
  const order = validSessionId
    ? await prisma.order.findUnique({
        where: { stripeSessionId: sessionId },
        select: { status: true, id: true, userId: true, mailedAt: true },
      })
    : null;
  const session = order?.userId ? await getSession() : null;
  const ownsOrder = Boolean(
    session?.user.emailVerified && session.user.id === order?.userId,
  );
  const paid = order?.status === "PAID";
  const links =
    paid && ownsOrder
      ? await getActiveSignedLinks(order.id).catch(() => null)
      : [];
  const date = new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin",
  });

  return (
    <main className="wrap py-12 lg:py-16">
      {validSessionId && paid && <ClearGuestCart sessionId={sessionId} />}
      {validSessionId && (
        <section className="mx-auto max-w-[640px] space-y-4">
          <h1>
            {paid ? "Vielen Dank für deine Bestellung" : "Zahlungsstatus"}
          </h1>
          {paid ? (
            <p>
              {order.mailedAt
                ? "Die Download-Links wurden per E-Mail verschickt."
                : "Die Download-Links werden per E-Mail verschickt."}
            </p>
          ) : order?.status === "REFUNDED" ? (
            <p>Die Bestellung wurde erstattet.</p>
          ) : (
            <>
              <p>
                Die Zahlung wurde noch nicht bestätigt. Lade die Seite in einem
                Moment erneut.
              </p>
              <Link
                className="btn-secondary"
                href={`/checkout/success?session_id=${encodeURIComponent(sessionId)}`}
              >
                Status aktualisieren
              </Link>
            </>
          )}
          {ownsOrder && paid && (
            <>
              <p className="break-words text-sm text-ink-mute">
                Bestellnummer {order.id}
              </p>
              {links === null && (
                <p className="text-sm text-danger">
                  Die Downloads sind gerade nicht verfügbar.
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
                        Gültig bis {date.format(expiresAt)} Uhr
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
          <h2>Neue Download-Links</h2>
        ) : (
          <h1>Neue Download-Links</h1>
        )}
        <p className="text-sm text-ink-mute">
          Die Bestellnummer findest du in deiner Bestellbestätigung.
        </p>
        <ResendForm />
      </section>
    </main>
  );
}
