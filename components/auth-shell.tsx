import Link from "next/link";
import type { ReactNode } from "react";
import { AsciiCity } from "@/components/ascii-city";
import { MotionToggle } from "@/components/motion-toggle";

/**
 * Two-column layout for sign-in, sign-up and password pages:
 * form on the left, ASCII city art on the right (from 1024px up).
 * Below 1024px the art becomes a short strip above the form.
 * The shell fills the viewport below the navbar; the site footer is hidden
 * on these pages (see .auth-shell in shop.css) and replaced by a small
 * legal link row, so the page does not scroll.
 */
const legalLinks = [
  ["imprint", "Imprint"],
  ["privacy", "Privacy"],
  ["terms", "Terms"],
] as const;

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-shell flex flex-1 flex-col lg:flex-row">
      <div
        aria-hidden="true"
        className="relative order-first h-28 shrink-0 sm:h-36 overflow-hidden border-b border-line bg-surface lg:order-last lg:h-auto lg:w-[54%] lg:border-b-0 lg:border-l"
      >
        <AsciiCity className="absolute inset-0" />
        <span className="absolute bottom-3 right-4 bg-surface px-1 font-mono text-xs text-ink-mute">
          night_city.txt
        </span>
      </div>
      <div className="flex flex-1 flex-col px-4 py-8 sm:px-8 lg:px-16 lg:py-10">
        <div className="m-auto w-full max-w-[400px] space-y-6">
          <div className="auth-title space-y-2">
            <p className="font-mono text-sm text-ink-mute">
              {`> ${title.toLowerCase()}`}
            </p>
            <h1>{title}</h1>
            {subtitle && <p className="text-ink-mute">{subtitle}</p>}
          </div>
          {children}
        </div>
        <MotionToggle className="mx-auto mt-6" />
        <nav
          aria-label="Legal information"
          className="mx-auto mt-8 flex w-full max-w-[400px] gap-4 text-xs text-ink-mute"
        >
          {legalLinks.map(([slug, label]) => (
            <Link key={slug} href={`/${slug}`} className="inline-flex min-h-6 items-center hover:text-ink">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
