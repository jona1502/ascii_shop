import { inter, mono } from "./fonts";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Brand, Navbar } from "@/components/navbar";
import { isAdmin } from "@/lib/admin";
import { getSession } from "@/lib/auth";
import { getCartCount } from "@/lib/cart";
import { getCategoryLinks } from "@/lib/categories";
import { customPath } from "@/lib/custom-order-rules";
import { socialLinks } from "@/lib/social-links";
import { getSettings } from "@/lib/settings";
import { bannerText } from "@/lib/settings-rules";
import { withdrawalPath } from "@/lib/withdrawal-rules";
import {
  defaultDescription,
  defaultShareImage,
  defaultTitle,
  siteName,
  siteUrl,
} from "@/lib/seo";
import { MaintenanceBanner } from "@/components/maintenance-banner";
import { PageViewTracker } from "@/components/page-view-tracker";
import { PromoSlot } from "@/components/promo-slot";
import "./globals.css";
import "@/components/shop.css";

// Read at request time: the shop address is not known at build.
export function generateMetadata(): Metadata {
  return {
    metadataBase: siteUrl(process.env.BETTER_AUTH_URL),
    title: { default: defaultTitle, template: `%s · ${siteName}` },
    description: defaultDescription,
    // For pages without pageMetadata; title and description follow the page.
    openGraph: { type: "website", siteName, images: [defaultShareImage] },
    twitter: { card: "summary_large_image" },
  };
}

const legalPages = {
  imprint: "Imprint",
  privacy: "Privacy",
  terms: "Terms",
  withdrawal: "Withdrawal",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [session, count, settings, categories] = await Promise.all([
    getSession(),
    getCartCount(),
    getSettings(),
    getCategoryLinks(),
  ]);
  const banner = bannerText(settings);
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="shop-body">
        <a href="#content" className="skip-link">
          Skip to content
        </a>
        <Navbar
          signedIn={Boolean(session)}
          admin={isAdmin(session?.user)}
          count={count}
          categories={categories}
        />
        {!isAdmin(session?.user) && <PageViewTracker />}
        {banner && <MaintenanceBanner text={banner} />}
        <Suspense>
          <PromoSlot settings={settings} />
        </Suspense>
        <div id="content" className="shop-page" tabIndex={-1}>
          {children}
        </div>
        <footer className="shop-footer">
          <div className="wrap shop-footer-inner">
            <Brand />
            {settings.withdrawalFunction && (
              <Link href={withdrawalPath} className="btn-secondary withdraw-link">
                Withdraw from contract
              </Link>
            )}
            <nav aria-label="Legal information">
              {Object.entries(legalPages).map(([slug, label]) => (
                <Link key={slug} href={`/${slug}`}>
                  {label}
                </Link>
              ))}
            </nav>
            <nav aria-label="Help">
              <Link href="/help">Help</Link>
              <Link href="/install">How to install</Link>
              {settings.customOrders && (
                <Link href={customPath}>Custom wallpaper</Link>
              )}
            </nav>
            <nav aria-label="Social media">
              {socialLinks.map(({ label, href }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer me"
                >
                  {label}
                </a>
              ))}
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
