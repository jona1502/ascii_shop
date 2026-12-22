import Link from "next/link";
import { getPreviewSources } from "@/components/preview-source";
import { getSession } from "@/lib/auth";
import { getCart, resolveCartEntries } from "@/lib/cart";
import { getOwnedScenes } from "@/lib/ownership";
import { getSettings } from "@/lib/settings";
import { checkoutClosedMessage, checkoutOpen } from "@/lib/settings-rules";
import { CartControls } from "./cart-controls";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Cart", robots: noindex };

const formatPrice = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});

export default async function CartPage() {
  const [entries, settings, session] = await Promise.all([
    getCart(),
    getSettings(),
    getSession(),
  ]);
  const checkoutClosed = !checkoutOpen(settings);
  const [resolvedEntries, owned] = await Promise.all([
    resolveCartEntries(entries),
    getOwnedScenes(entries.map((entry) => entry.scene)),
  ]);
  const items = entries.map((entry, index) => {
    const resolved = resolvedEntries[index];
    return {
      ...entry,
      title: resolved?.product.name ?? entry.scene,
      label: resolved?.plan.name ?? entry.package,
      poster: getPreviewSources(entry.scene).desktop?.replace(
        /\.mp4$/,
        ".jpg",
      ),
      price: resolved ? formatPrice.format(resolved.plan.price / 100) : null,
      subtotal: resolved?.plan.price ?? 0,
      owned: owned.has(entry.scene),
    };
  });

  return (
    <main className="wrap py-12 md:py-16">
      <h1 className="mb-8">Cart</h1>
      {items.length ? (
        <CartControls
          items={items}
          signedIn={Boolean(session)}
          countCampaign={settings.campaignPurchases}
          checkoutClosed={checkoutClosed ? checkoutClosedMessage : undefined}
          total={formatPrice.format(
            items.reduce((sum, item) => sum + item.subtotal, 0) / 100,
          )}
        />
      ) : (
        <div className="grid gap-4">
          <p className="text-ink-mute">Your cart is empty.</p>
          <Link href="/" className="btn-secondary w-fit">
            Continue shopping
          </Link>
        </div>
      )}
    </main>
  );
}
