import { sellerDetails } from "@/lib/seller";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  path: "/imprint",
  title: "Imprint",
});

// The seller data is only known at runtime.
export const dynamic = "force-dynamic";

export default function ImprintPage() {
  const seller = sellerDetails(process.env);
  return (
    <main className="wrap space-y-6 py-16">
      <h1>Imprint</h1>
      {seller ? (
        <address className="space-y-4 break-words not-italic">
          <p>
            {[seller.name, ...seller.address].map((line, index) => (
              <span key={index} className="block">
                {line}
              </span>
            ))}
          </p>
          <p>
            {seller.contact.map((line, index) => (
              <span key={index} className="block">
                {line}
              </span>
            ))}
          </p>
        </address>
      ) : (
        <>
          <p className="text-sm text-ink-mute">Placeholder</p>
          <p>
            Provider identification and contact details will be published here
            before the shop launches. Replace with lawyer-approved or generated
            text.
          </p>
        </>
      )}
    </main>
  );
}
