import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { chatForCustomer } from "@/lib/custom-chat";
import { findForUser } from "@/lib/custom-order";
import {
  customAccountPath,
  customPath,
  motifs,
  screens,
} from "@/lib/custom-order-rules";
import { noindex } from "@/lib/seo";
import { CustomChat } from "./chat";

export const metadata = { title: "Custom wallpaper", robots: noindex };

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

export default async function CustomOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();
  if (!session?.user.emailVerified)
    redirect(`/sign-in?next=${encodeURIComponent(customAccountPath(id))}`);
  const order = await findForUser(id, session.user.id);
  const view = order && (await chatForCustomer(id, session.user.id));
  if (!order || !view) notFound();

  const facts = [
    ["Ordered", date.format(order.createdAt)],
    ["Motif", motifs.find(({ value }) => value === order.motif)?.label],
    ["Screen", screens.find(({ value }) => value === order.screen)?.label],
  ];
  const brief = (
    <section
      aria-labelledby="brief-title"
      className="space-y-3 rounded-md border border-line p-4"
    >
      <h2 id="brief-title" className="text-lg font-semibold">
        Your brief
      </h2>
      <p className="break-words whitespace-pre-wrap">{order.description}</p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-mute">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );

  return (
    <main className="wrap account-main">
      {order.status === "DRAFT" ? (
        <>
          <h1>Custom wallpaper</h1>
          <p>
            The payment for this order is missing, so we have not started yet.{" "}
            <Link href={customPath} className="underline">
              Go to the order form
            </Link>
          </p>
          <div className="max-w-xl">{brief}</div>
        </>
      ) : (
        <CustomChat id={order.id} initial={view} brief={brief} />
      )}
    </main>
  );
}
