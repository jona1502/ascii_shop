import type { Seller } from "@/lib/seller";

function Lines({ lines }: { lines: string[] }) {
  return (
    <p>
      {lines.map((line, index) => (
        <span key={index} className="block">
          {line}
        </span>
      ))}
    </p>
  );
}

/** Name, address and contact of the operator, for imprint and privacy policy. */
export function SellerAddress({ seller }: { seller: Seller }) {
  return (
    <address className="space-y-4 break-words not-italic">
      <Lines lines={[seller.name, ...seller.address]} />
      <Lines lines={seller.contact} />
    </address>
  );
}
