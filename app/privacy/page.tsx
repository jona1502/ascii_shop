import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy Policy",
});

export default function LegalPage() {
  return (
    <main className="wrap space-y-6 py-16">
      <h1>Privacy Policy</h1>
      <p className="text-sm text-ink-mute">Placeholder</p>
      <p>
        The full privacy policy, including information on hosting, Cloudflare,
        Stripe and Resend, will appear here. Replace with lawyer-approved or
        generated text.
      </p>
      <h2 className="text-lg font-semibold">Visit statistics</h2>
      <p className="max-w-[70ch]">
        We count page views ourselves, without cookies and without an analytics
        service. For each view we store the page, the hour and a hash of your IP
        address and browser identifier. The hash uses a random key that is replaced
        every day, so we do not recognise you on another day. Your IP address and browser identifier are not
        stored in these statistics. The records are deleted after 25 months.
        Browsers that send Do Not Track or Global Privacy Control are not
        counted.
      </p>
      <h2 className="text-lg font-semibold">Downloads</h2>
      <p className="max-w-[70ch]">
        When you open a download link we record the time, the order, the file,
        whether the download was allowed and a keyed hash of your IP address. We
        use this to prevent misuse, to help with download problems and as proof
        of delivery in payment disputes. These records are deleted after 180
        days.
      </p>
    </main>
  );
}
