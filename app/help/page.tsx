import Link from "next/link";
import type { ReactNode } from "react";
import { ResendForm } from "@/app/checkout/success/resend-form";
import { stepText } from "@/lib/discount-rules";
import { pageMetadata } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { supportEmail } from "@/lib/support";

export const metadata = pageMetadata({
  path: "/help",
  title: "Help",
  description:
    "Get new download links and find answers about delivery, payment and file formats.",
});

// SUPPORT_EMAIL is only known at runtime.
export const dynamic = "force-dynamic";

const link = "underline underline-offset-4";

function Answer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </div>
  );
}

export default async function HelpPage() {
  const { quantityDiscounts, promotionCodes } = await getSettings();
  const support = supportEmail(process.env.SUPPORT_EMAIL);
  return (
    <main className="wrap max-w-3xl space-y-10 py-16">
      <header className="space-y-3">
        <h1>Help</h1>
        <p className="text-ink-mute">
          Get new download links and find short answers about your order. You
          do not need an account.
        </p>
      </header>

      <section
        id="new-links"
        aria-labelledby="new-links-title"
        className="scroll-mt-24 space-y-4"
      >
        <h2 id="new-links-title">Request new download links</h2>
        <p className="text-ink-mute">
          Enter your order number and the email address you used for the
          purchase. You find the order number in your order confirmation.
        </p>
        <div className="max-w-[400px]">
          <ResendForm />
        </div>
      </section>

      <section aria-labelledby="answers" className="space-y-6">
        <h2 id="answers">Questions and answers</h2>
        <Answer title="How do I get my files?">
          <p>
            After payment you receive an email with download links. The links
            in the email are valid for 7 days. Check your spam folder if the
            email does not show up. If you have an account, you can also
            download your files under{" "}
            <Link className={link} href="/account">
              My wallpapers
            </Link>{" "}
            at any time.
          </p>
        </Answer>
        <Answer title="My links have expired or do not work.">
          <p>
            Use the form above to have new links sent to your purchase email.
            With an account you need no new links: downloads under My wallpapers
            do not expire. Each file can be downloaded there up to 50 times
            within 30 days. Purchases made without an account are added to it
            once you sign up with the same email address and confirm it.
          </p>
        </Answer>
        <Answer title="How can I pay?">
          <p>By card. The payment is handled by Stripe.</p>
        </Answer>
        {quantityDiscounts.length > 0 && (
          <Answer title="Is there a quantity discount?">
            <p>
              Yes, on every scene of one order:{" "}
              {quantityDiscounts.map(stepText).join(", ")}. The day and the
              night version of a motif count as two scenes. Scenes from earlier
              orders do not count. The cart shows the discount before you pay.
            </p>
          </Answer>
        )}
        {promotionCodes && (
          <Answer title="Where do I enter a discount code?">
            <p>
              On the Stripe payment page, after you check out in the cart.
              Codes for first orders are different: enter them in the cart and
              sign in with a confirmed email address. They work only if you have
              not ordered before, and cannot be combined with another code.
            </p>
          </Answer>
        )}
        <Answer title="Which file fits my screen?">
          <p>
            Videos and still images come in 1920x1080, 2560x1440, 3440x1440
            (ultrawide) and 3840x2160, plus a square 1080x1080 version. Each
            product page lists the files in the pack. See{" "}
            <Link className={link} href="/install">
              How to install
            </Link>{" "}
            for choosing and setting up your wallpaper.
          </p>
        </Answer>
        <Answer title="What about withdrawal, refunds and the right of use?">
          <p>
            See{" "}
            <Link className={link} href="/withdrawal">
              Right of Withdrawal
            </Link>{" "}
            and{" "}
            <Link className={link} href="/terms">
              Terms and Conditions
            </Link>
            .
          </p>
        </Answer>
      </section>

      {support && (
        <section aria-labelledby="contact" className="space-y-3">
          <h2 id="contact">Contact</h2>
          <p>
            Something else, or a typo in your email address at checkout? Write
            to{" "}
            <a className={link} href={`mailto:${support}`}>
              {support}
            </a>
            .
          </p>
        </section>
      )}
    </main>
  );
}
