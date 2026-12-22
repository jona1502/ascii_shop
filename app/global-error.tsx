"use client";

import { ErrorView } from "@/components/error-view";
import { inter, mono } from "./fonts";
import "./globals.css";
import "@/components/shop.css";

// Replaces the root layout when that layout fails, for example without a
// database. It therefore brings its own document, styles and fonts.
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body className="shop-body">
        <title>Something went wrong · ASCII Shop</title>
        <header className="shop-header">
          <div className="wrap shop-nav">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="shop-brand">
              ascii_shop
            </a>
          </div>
        </header>
        <div className="shop-page">
          <ErrorView retry={retry} />
        </div>
      </body>
    </html>
  );
}
