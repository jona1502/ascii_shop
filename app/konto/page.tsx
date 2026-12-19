import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getProduct } from "@/lib/products";
import { getActiveSignedLinks } from "@/lib/r2";
import { ResendLinks } from "./downloads";

const money = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});
const date = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});
const statusLabels = {
  PAID: "Bezahlt",
  PENDING: "Ausstehend",
  REFUNDED: "Erstattet",
} as const;

export default async function AccountPage() {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/anmelden");

  const orders = await prisma.order.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: { items: true },
  });

  return (
    <main className="wrap space-y-8 py-12 md:py-24">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <h1>Bestellungen</h1>
        <Link href="/konto/einstellungen" className="btn-secondary">
          Kontoeinstellungen
        </Link>
      </header>
      {orders.length === 0 && <p>Du hast noch keine Bestellungen.</p>}
      {await Promise.all(
        orders.map(async (order) => {
          const links =
            order.status === "PAID"
              ? await getActiveSignedLinks(order.id).catch(() => null)
              : [];
          return (
            <section
              className="space-y-4 border-t border-line pt-6"
              key={order.id}
            >
              <h2 className="break-all text-lg font-semibold">
                Bestellung {order.id}
              </h2>
              <p className="text-sm text-ink-mute">
                {date.format(order.createdAt)} · {statusLabels[order.status]}
                <span className="price ml-3 text-ink">
                  {money.format(order.total / 100)}
                </span>
              </p>
              <ul className="space-y-1">
                {order.items.map((item) => {
                  const product = getProduct(item.scene);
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
              {order.status === "PAID" && (
                <>
                  {links === null ? (
                    <p className="text-sm">
                      Downloads sind gerade nicht verfügbar.
                    </p>
                  ) : links.length === 0 ? (
                    <p className="text-sm">
                      Für diese Bestellung sind keine gültigen Links verfügbar.
                    </p>
                  ) : (
                    <ul className="space-y-2 rounded-md bg-surface p-4 text-sm">
                      {links.map(({ file, url, expiresAt }) => (
                        <li key={url} className="break-all">
                          <a className="font-mono underline" href={url}>
                            {file.split("/").pop()}
                          </a>
                          <span className="text-ink-mute">
                            {" · Gültig bis "}
                            {date.format(expiresAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <ResendLinks orderId={order.id} email={order.email} />
                </>
              )}
            </section>
          );
        }),
      )}
    </main>
  );
}
