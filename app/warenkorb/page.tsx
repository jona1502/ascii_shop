import Link from "next/link";
import { getCart, resolveCartEntry } from "@/lib/cart";
import { CartControls } from "./cart-controls";

const formatPrice = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});

export default async function CartPage() {
  const entries = await getCart();
  const items = entries.map((entry) => {
    const resolved = resolveCartEntry(entry);
    return {
      ...entry,
      title: resolved?.product.name ?? entry.scene,
      label: resolved?.plan.name ?? entry.package,
      price: resolved ? formatPrice.format(resolved.plan.price / 100) : null,
      subtotal: resolved?.plan.price ?? 0,
    };
  });

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-12 md:py-20">
      <h1 className="mb-8 text-3xl font-semibold tracking-tight md:text-5xl">
        Warenkorb
      </h1>
      {items.length ? (
        <CartControls
          items={items}
          total={formatPrice.format(
            items.reduce((sum, item) => sum + item.subtotal, 0) / 100,
          )}
        />
      ) : (
        <div className="grid gap-4 border border-slate-700 p-6">
          <p>Dein Warenkorb ist leer.</p>
          <Link
            href="/"
            className="w-fit text-emerald-300 underline underline-offset-4"
          >
            Szenen entdecken
          </Link>
        </div>
      )}
    </main>
  );
}
