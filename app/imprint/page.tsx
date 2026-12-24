import { SellerAddress } from "@/components/seller-address";
import { sellerDetails } from "@/lib/seller";
import { noindex, pageMetadata } from "@/lib/seo";

// It names the seller, a private person.
export const metadata = {
  ...pageMetadata({
    path: "/imprint",
    title: "Imprint",
  }),
  robots: noindex,
};

// The seller data is only known at runtime.
export const dynamic = "force-dynamic";

export default function ImprintPage() {
  const seller = sellerDetails(process.env);
  return (
    <main className="wrap space-y-6 py-16">
      <h1>Imprint</h1>
      {seller ? (
        <>
          <p>Information according to § 5 DDG (German Digital Services Act)</p>
          <SellerAddress seller={seller} />
          <p>Legal form: sole proprietorship (Einzelunternehmen)</p>
          <h2 className="text-lg font-semibold">Consumer dispute resolution</h2>
          <p className="max-w-[70ch]">
            We are neither willing nor obliged to take part in dispute
            resolution proceedings before a consumer arbitration board.
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-mute">Placeholder</p>
          <p>
            Provider identification and contact details will be published here
            before the shop launches.
          </p>
        </>
      )}
    </main>
  );
}
