import type { Metadata } from "next";
import Link from "next/link";
import { Ascii404 } from "@/components/ascii-404";

export const metadata: Metadata = { title: "Page not found" };

const categories = [
  ["nature", "Nature"],
  ["cities", "Cities"],
  ["football", "Football"],
] as const;

export default function NotFound() {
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
        {categories.map(([slug, label]) => (
          <Link key={slug} href={`/category/${slug}`} className="btn-secondary">
            {label}
          </Link>
        ))}
      </div>
    </main>
  );
}
