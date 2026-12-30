import Link from "next/link";
import { redirect } from "next/navigation";
import { MotionToggle } from "@/components/motion-toggle";
import { loadPreviews } from "@/components/preview-media";
import { ProductCard } from "@/components/product-card";
import { getAccountOrders, getLibraryProducts } from "@/lib/account-downloads";
import { libraryCards } from "@/lib/account-library";
import { getSession } from "@/lib/auth";
import { getCatalog, getProducts } from "@/lib/catalog";
import { customAccountPath, customOrderIdOf } from "@/lib/custom-order-rules";
import { assertStorage } from "@/lib/r2";
import { noindex } from "@/lib/seo";
import { LibraryCard } from "./library-card";

export const metadata = { title: "My wallpapers", robots: noindex };

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

function downloadsWork() {
  try {
    assertStorage();
    return true;
  } catch {
    return false;
  }
}

export default async function AccountPage() {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/sign-in");

  const orders = await getAccountOrders(session.user.id);
  const cards = libraryCards(orders, await getLibraryProducts(orders));

  if (!cards.length) {
    const suggestions = (await getProducts())
      .filter((product) => product.available)
      .slice(0, 3);
    return (
      <main className="wrap account-main">
        <h1>My wallpapers</h1>
        <p className="text-ink-mute">
          No wallpapers yet.{" "}
          {orders.length > 0 ? (
            <>
              Your{" "}
              <Link className="underline" href="/account/orders">
                orders
              </Link>{" "}
              show why there is nothing to download.
            </>
          ) : (
            "The scenes you buy appear here, ready to download at any time."
          )}
        </p>
        {suggestions.length > 0 && (
          <section className="space-y-4" aria-labelledby="suggestions">
            <h2 id="suggestions" className="text-lg">
              Scenes to start with
            </h2>
            <div className="shop-card-grid shop-card-grid-related">
              {suggestions.map((product) => (
                <ProductCard key={product.slug} product={product} large />
              ))}
            </div>
          </section>
        )}
      </main>
    );
  }

  const [previews, catalog] = await Promise.all([loadPreviews(), getCatalog()]);
  const onSale = new Set(catalog.map((product) => product.slug));
  const available = downloadsWork();
  // A custom wallpaper has no preview and no product page, but a chat.
  const customOf = (slug: string) => {
    const id = customOrderIdOf(slug);
    const bought = orders.find((order) =>
      order.items.some((item) => item.scene === slug),
    );
    return id && bought
      ? { chat: customAccountPath(id), ordered: date.format(bought.createdAt) }
      : undefined;
  };
  return (
    <main className="wrap account-main">
      <div className="account-title">
        <h1>My wallpapers</h1>
        <div className="account-title-actions">
          <Link className="inline-flex min-h-11 items-center underline" href="/install">
            How to install
          </Link>
          <MotionToggle />
        </div>
      </div>
      {!available && (
        <p role="alert" className="text-sm text-danger">
          Downloads are currently unavailable. Please try again later.
        </p>
      )}
      <ul className="account-library">
        {cards.map((card) => (
          <li key={card.slug}>
            <LibraryCard
              card={card}
              href={onSale.has(card.slug) ? `/product/${card.slug}` : undefined}
              custom={customOf(card.slug)}
              media={Object.fromEntries(
                card.scenes
                  .filter(({ slug }) => !customOrderIdOf(slug))
                  .map(({ slug }) => [slug, previews(slug, "desktop", true)]),
              )}
              available={available}
            />
          </li>
        ))}
      </ul>
    </main>
  );
}
