import type { Metadata } from "next";
import Link from "next/link";
import { Ascii404 } from "@/components/ascii-404";
import { getCategoryLinks } from "@/lib/categories";

export const metadata: Metadata = { title: "Page not found" };

export default async function NotFound() {
  const categories = await getCategoryLinks();
  return (
    <main className="notfound wrap">
      <Ascii404 />
      <h1>Page not found</h1>
      <p className="text-ink-mute">
        The page you are looking for does not exist or has moved.
      </p>
      <div className="notfound-actions">
        <Link href="/" className="btn">
          Back to the shop
        </Link>
        {categories.map(({ slug, name }) => (
          <Link key={slug} href={`/category/${slug}`} className="btn-secondary">
            {name}
          </Link>
        ))}
      </div>
    </main>
  );
}
