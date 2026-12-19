import { inter, mono } from "./fonts";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand, Navbar } from "@/components/navbar";
import { isAdmin } from "@/lib/admin";
import { getSession } from "@/lib/auth";
import { getCartCount } from "@/lib/cart";
import "./globals.css";
import "@/components/shop.css";

export const metadata: Metadata = {
  title: {
    default: "ASCII Shop · Animierte Wallpaper",
    template: "%s · ASCII Shop",
  },
  description:
    "Animierte ASCII-Wallpaper für Desktop und Handy. Als nahtlose Video-Loops und Standbilder.",
};

const legalPages = {
  impressum: "Impressum",
  datenschutz: "Datenschutz",
  agb: "AGB",
  widerruf: "Widerruf",
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [session, count] = await Promise.all([getSession(), getCartCount()]);
  return (
    <html lang="de" className={`${inter.variable} ${mono.variable}`}>
      <body className="shop-body">
        <Navbar
          signedIn={Boolean(session)}
          admin={isAdmin(session?.user)}
          count={count}
        />
        <div className="shop-page">{children}</div>
        <footer className="shop-footer">
          <div className="wrap shop-footer-inner">
            <Brand />
            <nav aria-label="Rechtliche Informationen">
              {Object.entries(legalPages).map(([slug, label]) => (
                <Link key={slug} href={`/${slug}`}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
