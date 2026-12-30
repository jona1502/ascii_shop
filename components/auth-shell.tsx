import Link from "next/link";
import type { ReactNode } from "react";
import { AuthArt } from "@/components/auth-art";
import { MotionToggle } from "@/components/motion-toggle";
import { loadPreviews } from "@/components/preview-media";
import { loadAuthScene } from "@/lib/auth-scene";
import { getProduct } from "@/lib/catalog";

/**
 * Two-column layout for sign-in, sign-up and password pages:
 * form on the left, a scene of the shop on the right (from 1024px up).
 * Below 1024px the picture is on top and the form follows directly.
 * The shell fills the viewport below the navbar; the site footer is hidden
 * on these pages (see .auth-shell in shop.css) and replaced by a small
 * legal link row, so the page does not scroll.
 */
const legalLinks = [
  ["imprint", "Imprint"],
  ["privacy", "Privacy"],
  ["terms", "Terms"],
] as const;

export async function AuthShell({
  title,
  subtitle,
  scene,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Slug of the scene beside the form. */
  scene: string;
  children: ReactNode;
}) {
  const art = await loadAuthScene(scene, getProduct, loadPreviews);
  return (
    <main className="auth-shell flex flex-1 flex-col lg:flex-row">
      <div
        data-testid="auth-art"
        className="auth-picture relative order-first shrink-0 overflow-hidden border-b border-line bg-surface lg:order-last lg:w-[54%] lg:border-b-0 lg:border-l"
      >
        <AuthArt scene={art} />
      </div>
      <div className="auth-form-column flex flex-1 flex-col px-4 pt-5 pb-8 sm:px-8 lg:py-10">
        <div className="mx-auto w-full max-w-[400px] space-y-6 lg:m-auto">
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
