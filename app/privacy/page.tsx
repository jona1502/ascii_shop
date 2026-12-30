import type { ReactNode } from "react";
import { SellerAddress } from "@/components/seller-address";
import { sellerDetails } from "@/lib/seller";
import { noindex, pageMetadata } from "@/lib/seo";
import { getSettings } from "@/lib/settings";

// It names the seller, a private person.
export const metadata = {
  ...pageMetadata({
    path: "/privacy",
    title: "Privacy Policy",
  }),
  robots: noindex,
};

// The seller data is only known at runtime.
export const dynamic = "force-dynamic";

// Draft of 2026-12-23, written from what the shop does, not yet checked by a
// lawyer (issue #35). What the shop stores is listed in docs/loeschkonzept.md:
// a change there usually needs a change here.
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="max-w-[70ch] space-y-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function PrivacyPage() {
  const { campaignPurchases, withdrawalFunction } = await getSettings();
  const seller = sellerDetails(process.env);
  return (
    <main className="wrap space-y-8 py-16">
      <h1>Privacy Policy</h1>
      <p className="text-sm text-ink-mute">Version 2026-12-30</p>

      <Section title="Controller">
        <p>Responsible for the processing of your data in this shop is:</p>
        {seller ? (
          <SellerAddress seller={seller} />
        ) : (
          <p>
            Name and contact details will be published here before the shop
            launches.
          </p>
        )}
      </Section>

      <Section title="Visiting the shop">
        <p>
          When you open a page, your browser sends your IP address, the address
          of the page, the time and details of your browser. We need this data
          to deliver the page and to protect the shop against attacks. The legal
          basis is our legitimate interest in a secure and working shop (Art.
          6(1)(f) GDPR).
        </p>
        <p>
          To limit repeated requests, for example when signing in, we count them
          for a short time. These counters are deleted after they expire.
        </p>
      </Section>

      <Section title="Cookies and local storage">
        <p>
          We only use storage that is needed for functions you ask for (§ 25(2)
          no. 2 TDDDG). There are no advertising or analytics cookies.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Sign-in: keeps you signed in, for 7 days after your last use.</li>
          <li>Cart without an account: the chosen scenes, for 30 days.</li>
          <li>First-order code entered in the cart: the code, for one day.</li>
          <li>
            Checkout without an account: the number of the payment process, for
            one day, so that the cart can be emptied after the purchase.
          </li>
          <li>
            “Pause animations”: your choice, in the local storage of your
            browser until you delete it.
          </li>
        </ul>
      </Section>

      <Section title="Visit statistics">
        <p>
          We count page views ourselves, without cookies and without an
          analytics service. For each view we store the page, the hour and a
          hash of your IP address and browser identifier. The hash uses a random
          key that is replaced every day, so we do not recognise you on another
          day. Your IP address and browser identifier are not stored in these
          statistics. The records are deleted after 25 months. Browsers that
          send Do Not Track or Global Privacy Control are not counted. The legal
          basis is our legitimate interest in improving the shop (Art. 6(1)(f)
          GDPR).
        </p>
        <p>
          Some of our links name where we published them, for example
          ?from=tiktok. If you open the shop through such a link, we store that
          name with the first view of the visit. Only names from a fixed list
          are kept: TikTok, Instagram, YouTube, Pinterest and newsletter. We do
          not store the page you came from or click identifiers of other
          services.
        </p>
        {campaignPurchases && (
          <p>
            If you buy something before you close or reload the page, the name is
            passed to Stripe with your checkout. Once your payment is received,
            it is added to a daily count of purchases per name. It is not stored
            with your order. Browsers that send Do Not Track or Global Privacy
            Control are not counted here either.
          </p>
        )}
      </Section>

      <Section title="Account">
        <p>
          An account is optional. For it we store your name, your email address,
          a hash of your password, your cart and your orders. For each sign-in
          we store the IP address and the browser identifier until the session
          has expired. The legal basis is the contract about your account (Art.
          6(1)(b) GDPR) and, for the sign-in data, our legitimate interest in
          protecting accounts (Art. 6(1)(f) GDPR). You can delete your account
          in its settings at any time.
        </p>
      </Section>

      <Section title="Orders and payment">
        <p>
          For an order we store your email address, your country, the scenes, the
          amounts, the time, the payment reference and the wording and time of
          your agreement to immediate delivery. We need this data to perform the
          contract (Art. 6(1)(b) GDPR) and to meet our duties under tax and
          commercial law (Art. 6(1)(c) GDPR). We keep it as long as these laws
          require.
        </p>
        <p>
          You enter your payment data and billing address on a page of Stripe.
          We never receive your full card number. Stripe also uses data on its
          own responsibility, for example to prevent fraud. See the{" "}
          <a
            className="underline underline-offset-4"
            href="https://stripe.com/privacy"
          >
            privacy policy of Stripe
          </a>
          . Without an email address and payment data we cannot process an order.
        </p>
      </Section>

      <Section title="Custom wallpapers and chat">
        <p>
          If you order a custom wallpaper, we store what you ask for (kind of
          motif, description and screen), the state of the order, the messages
          of the chat in your account and the files you and we attach to them,
          with the times. We need this data to make your wallpaper with you and
          to hand it to you (Art. 6(1)(b) GDPR). You see it in your account, and
          we see it as the operator of the shop. Do not send data about other
          people.
        </p>
        <p>
          We do not keep your picture files as you send them. Our server builds
          each picture anew, which removes location data, camera details and
          other metadata, and the original file name. What is visible in the
          picture stays. Files we send you, such as your finished wallpaper,
          are stored unchanged with their names. All files lie in a private
          storage at Cloudflare R2, and only you and we can open them.
        </p>
        <p>
          Stripe gets the price and your email address for the payment, but
          neither your description nor your messages. Emails about new messages
          only link to the chat and do not contain the text or the files.
        </p>
        <p>
          A request that was not paid is deleted 30 days after its last change.
          Paid requests and their chat are kept with the order. If you delete
          your account, unpaid requests are deleted, and paid ones lose their
          description and chat, including all files in it, so download your
          wallpaper first. What remains is the kind of motif, the screen, the
          price and the state.
        </p>
      </Section>

      <Section title="Emails">
        <p>
          We send emails about your orders and your account. We record the
          recipient, the kind of email, the time and whether it was sent, to
          help with delivery problems and to prove that we sent it (Art. 6(1)(b)
          and (f) GDPR). If you write to us, we use your message to answer it.
          We do not send advertising.
        </p>
      </Section>

      <Section title="Downloads">
        <p>
          When you open a download link we record the time, the order, the file,
          whether the download was allowed and a keyed hash of your IP address.
          We use this to prevent misuse, to help with download problems and as
          proof of delivery in payment disputes (Art. 6(1)(b) and (f) GDPR).
          These records are deleted after 180 days.
        </p>
      </Section>

      {withdrawalFunction && (
        <Section title="Withdrawal from a contract">
          <p>
            If you declare a withdrawal online, we store your name, your email
            address, the order number, the items you name and the time. We need
            this to confirm and handle your declaration (Art. 6(1)(c) GDPR).
          </p>
        </Section>
      )}

      <Section title="Who receives data">
        <p>
          These providers process data for us, as far as their task requires it:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Hetzner Online GmbH, Germany: server and database</li>
          <li>
            Cloudflare, Inc., USA: protection and delivery of the website,
            storage of the files
          </li>
          <li>
            Stripe Payments Europe, Limited, Ireland: payment and tax
            calculation
          </li>
          <li>Resend (Plus Five Five, Inc.), USA: sending emails</li>
        </ul>
        <p>
          Data can also be processed in the USA or other countries outside the
          European Economic Area. This is based on an adequacy decision of the
          European Commission, such as the EU-US Data Privacy Framework for
          certified companies, or on the standard contractual clauses of the
          European Commission (Art. 45 and 46 GDPR). You can ask us for a copy
          of the safeguards.
        </p>
        <p>
          Our links to TikTok and Instagram are plain links. These services
          receive data only when you open them.
        </p>
      </Section>

      <Section title="How long data is kept">
        <p>
          Where no period is named above, we delete data once it is no longer
          needed for its purpose and no law requires us to keep it. Deleted data
          can remain in encrypted backups for a limited time.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          You have the right of access to your data, to rectification, erasure,
          restriction of processing and data portability (Art. 15 to 20 GDPR).
          Write to the address above. You can also complain to a data protection
          supervisory authority, for example the one where you live.
        </p>
        <p>
          <strong>
            Right to object: where processing is based on legitimate interests
            (Art. 6(1)(f) GDPR), you can object to it at any time on grounds
            relating to your particular situation (Art. 21 GDPR).
          </strong>
        </p>
        <p>
          We do not make automated decisions with legal effect for you (Art. 22
          GDPR).
        </p>
      </Section>
    </main>
  );
}
