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
    <main className="mx-auto w-full max-w-3xl space-y-8 px-6 py-12 md:py-20">
      {validSessionId && paid && <ClearGuestCart sessionId={sessionId} />}
      {validSessionId && (
        <section className="space-y-4">
          <h1 className="text-3xl font-semibold">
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
                className="underline"
                href={`/checkout/erfolg?session_id=${encodeURIComponent(sessionId)}`}
              >
                Status aktualisieren
              </Link>
            </>
          )}
          {ownsOrder && paid && (
            <>
              <p className="break-all">Bestellnummer {order.id}</p>
              {links === null && (
                <p>Die Downloads sind gerade nicht verfügbar.</p>
              )}
              {links && links.length > 0 && (
                <ul className="space-y-2">
                  {links.map(({ file, url, expiresAt }) => (
                    <li key={file} className="break-all text-sm">
                      <a className="text-cyan-300 underline" href={url}>
                        {file.split("/").at(-1)}
                      </a>
                      {" · Gültig bis "}
                      {date.format(expiresAt)} Uhr
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}
      <section className="space-y-4 border border-slate-700 p-5">
        {validSessionId ? (
          <h2 className="text-xl font-semibold">Neue Download-Links</h2>
        ) : (
          <h1 className="text-3xl font-semibold">Neue Download-Links</h1>
        )}
        <p>Die Bestellnummer findest du in deiner Bestellbestätigung.</p>
        <ResendForm />
      </section>
    </main>
  );
}
