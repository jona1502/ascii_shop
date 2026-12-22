import type { Metadata } from "next";
import Link from "next/link";
import { noindex } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Download not available",
  robots: noindex,
};

// Change to "/help#new-links" once the help page exists.
const newLinksPath = "/checkout/success";

/** Where the download route sends every link it refuses. */
export default async function DownloadUnavailablePage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const expired = (await searchParams).reason === "expired";
  return (
    <main className="notfound wrap">
      <h1>
        {expired
          ? "This download link has expired"
          : "This download link does not work"}
      </h1>
      <p className="max-w-[60ch] text-ink-mute">
        {expired
          ? "Download links work for 7 days."
          : "The address may be incomplete, or the link is no longer valid."}{" "}
        With your order number and purchase email you can request new links.
      </p>
      <div className="notfound-actions">
        <Link href={newLinksPath} className="btn">
          Request new links
        </Link>
        <Link href="/" className="btn-secondary">
          Back to the shop
        </Link>
      </div>
    </main>
  );
}
