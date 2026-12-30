import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CustomExamples } from "@/components/custom-examples";
import { priceText } from "@/components/price-text";
import { getSession } from "@/lib/auth";
import { fullMessage } from "@/lib/custom-checkout";
import { countOpen } from "@/lib/custom-order";
import { customPath, customPriceCents } from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import { pageMetadata } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { checkoutOpen } from "@/lib/settings-rules";
import { shopStripe } from "@/lib/stripe-mode";
import { priceNote, taxMode } from "@/lib/tax-mode";
import { CustomForm } from "./custom-form";

export const metadata = pageMetadata({
  path: customPath,
  title: "Custom wallpaper",
  description:
    "Your city, your pet or your car as an animated ASCII wallpaper, made for you and agreed with you in a chat.",
});
export const dynamic = "force-dynamic";

const steps = [
  [
    "Describe",
    "Tell us what you want to see and which screen it is for.",
  ],
  ["Pay", "You pay right away by card, on a page of Stripe."],
  [
    "Chat with us",
    "In your account you write with us and see previews, until you are happy with your wallpaper.",
  ],
  [
    "Get your files",
    "The finished files arrive by email and stay in your account.",
  ],
] as const;

const signInHref = `?next=${encodeURIComponent(customPath)}`;

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-4 rounded-md bg-surface p-4 sm:p-6">
      {children}
    </div>
  );
}

export default async function CustomPage({
  searchParams,
}: {
  searchParams: Promise<{ cancelled?: string | string[] }>;
}) {
  const settings = await getSettings();
  if (!settings.customOrders) notFound();
  const [session, open, { cancelled }] = await Promise.all([
    getSession(),
    countOpen(),
    searchParams,
  ]);
  const user = session?.user.emailVerified ? session.user : null;
  const paused =
    !checkoutOpen(settings) ||
    !taxMode(process.env) ||
    !shopStripe(process.env).mode;
  const full = open >= settings.customOrderLimit;
  // A request that was not paid fills the form again.
  const draft =
    user && !paused && !full
      ? await prisma.customOrder.findFirst({
          where: { userId: user.id, status: "DRAFT" },
          orderBy: { createdAt: "desc" },
          select: { motif: true, description: true, screen: true },
        })
      : null;
  const note = priceNote(process.env);

  return (
    <main className="wrap py-12 lg:py-16">
      <header className="max-w-[70ch] space-y-4">
        <h1>Custom wallpaper</h1>
        <p>
          Your city, your pet, your car or a landscape you love, as an animated
          ASCII wallpaper made for you.
        </p>
      </header>
      <div className="mt-8 mb-12">
        <CustomExamples />
      </div>
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="max-w-[70ch] space-y-10">
          <p>
            <strong className="price">{priceText(customPriceCents)}</strong>
            {note && <span className="ml-2 text-sm text-ink-mute">{note}</span>}
            <span className="block text-sm text-ink-mute">
              One motif, one payment.
            </span>
          </p>
          <section className="space-y-4" aria-labelledby="custom-steps">
            <h2 id="custom-steps" className="text-lg">
              How it works
            </h2>
            <ol className="divide-y divide-line border-y border-line">
              {steps.map(([title, text], index) => (
                <li
                  key={title}
                  className="grid grid-cols-[2rem_minmax(0,1fr)] py-4"
                >
                  <span className="font-mono text-ink-mute" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="font-medium">{title}</h3>
                    <p className="text-sm text-ink-mute">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section className="space-y-4" aria-labelledby="custom-limits">
            <h2 id="custom-limits" className="text-lg">
              What we do not make
            </h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Club crests and logos</li>
              <li>Characters from films or games</li>
              <li>Recognisable people</li>
              <li>Other people’s artwork</li>
            </ul>
            <p className="text-sm text-ink-mute">
              If a request is one of these, we turn it down and refund your
              payment.
            </p>
          </section>
        </div>

        <section
          id="order"
          className="scroll-mt-24 space-y-4"
          aria-labelledby="custom-order"
        >
          <h2 id="custom-order" className="text-lg">
            Your motif
          </h2>
          {cancelled && (
            <p role="status" className="text-sm">
              Payment cancelled. Nothing was charged.
            </p>
          )}
          {paused ? (
            <Notice>
              <p>
                Ordering is paused right now. Please try again later.
              </p>
            </Notice>
          ) : full ? (
            <Notice>
              <p>{fullMessage}</p>
            </Notice>
          ) : user ? (
            <CustomForm
              draft={draft}
              price={priceText(customPriceCents)}
              priceCents={customPriceCents}
              priceNote={note}
            />
          ) : (
            <Notice>
              <p>
                {session
                  ? "Please confirm your email address first: sign in again to get a code."
                  : "You need an account with a confirmed email address, because we talk about your wallpaper there."}
              </p>
              <Link href={`/sign-in${signInHref}`} className="btn w-full">
                Sign in to order
              </Link>
              <p className="text-sm text-ink-mute">
                New here?{" "}
                <Link
                  href={`/sign-up${signInHref}`}
                  className="text-ink underline underline-offset-4"
                >
                  Create an account
                </Link>
              </p>
            </Notice>
          )}
        </section>
      </div>
    </main>
  );
}
