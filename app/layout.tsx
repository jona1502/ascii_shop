import { inter, mono } from "./fonts";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand, Navbar } from "@/components/navbar";
import { isAdmin } from "@/lib/admin";
import { getSession } from "@/lib/auth";
import { getCartCount } from "@/lib/cart";
import { socialLinks } from "@/lib/social-links";
import { getSettings } from "@/lib/settings";
import { bannerText } from "@/lib/settings-rules";
import { MaintenanceBanner } from "@/components/maintenance-banner";
import { PageViewTracker } from "@/components/page-view-tracker";
import "./globals.css";
import "@/components/shop.css";

export const metadata: Metadata = {
  title: {
    default: "ASCII Shop · Animated Wallpapers",
    template: "%s · ASCII Shop",
  },
  description:
    "Animated ASCII wallpapers for your desktop. As seamless video loops and still images.",
};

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
  const [session, count, settings] = await Promise.all([
    getSession(),
    getCartCount(),
    getSettings(),
  ]);
  const banner = bannerText(settings);
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="shop-body">
        <Navbar
          signedIn={Boolean(session)}
          admin={isAdmin(session?.user)}
          count={count}
        />
        {!isAdmin(session?.user) && <PageViewTracker />}
        {banner && <MaintenanceBanner text={banner} />}
        <div className="shop-page">{children}</div>
        <footer className="shop-footer">
          <div className="wrap shop-footer-inner">
            <Brand />
            <nav aria-label="Legal information">
              {Object.entries(legalPages).map(([slug, label]) => (
                <Link key={slug} href={`/${slug}`}>
                  {label}
                </Link>
              ))}
            </nav>
            <nav aria-label="Help">
              <Link href="/install">How to install</Link>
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
