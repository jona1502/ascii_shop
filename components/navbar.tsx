"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { categories } from "@/lib/types";

export function Brand() {
  return (
    <Link href="/" className="shop-brand" aria-label="ASCII Shop, Startseite">
      <span className="shop-mark" aria-hidden="true">
        &gt;_
      </span>
      <span>
        ASCII<span className="shop-accent">.</span>SHOP
      </span>
    </Link>
  );
}

export function Navbar({
  count,
  signedIn,
}: {
  count: number;
  signedIn: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const mobile = useRef<HTMLDetailsElement>(null);
  const account = useRef<HTMLDetailsElement>(null);
  const [logoutError, setLogoutError] = useState(false);

  function closeMenus() {
    if (mobile.current) mobile.current.open = false;
    if (account.current) account.current.open = false;
  }

  async function signOut() {
    setLogoutError(false);
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setLogoutError(true);
        return;
      }
      closeMenus();
      router.replace("/");
      router.refresh();
    } catch {
      setLogoutError(true);
    }
  }

  const categoryLinks = Object.entries(categories).map(([slug, name]) => {
    const href = `/kategorie/${slug}`;
    return (
      <Link
        key={slug}
        href={href}
        aria-current={pathname === href ? "page" : undefined}
        onClick={closeMenus}
      >
        {name}
      </Link>
    );
  });

  const accountLinks = (
    <>
      <Link href="/konto" onClick={closeMenus}>
        Bestellungen
      </Link>
      <Link href="/konto/einstellungen" onClick={closeMenus}>
        Kontoeinstellungen
      </Link>
      <button type="button" onClick={signOut}>
        Abmelden
      </button>
      {logoutError && <p role="status">Abmelden fehlgeschlagen.</p>}
    </>
  );

  return (
    <header className="shop-header">
      <nav className="shop-wrap shop-nav" aria-label="Hauptnavigation">
        <Brand />
        <div className="shop-nav-categories">{categoryLinks}</div>
        <div className="shop-nav-actions">
          <Link
            className="shop-cart"
            href="/warenkorb"
            aria-label={`Warenkorb mit ${count} Positionen`}
          >
            <span className="shop-cart-icon" aria-hidden="true" />
            <span className="shop-cart-count" aria-hidden="true">
              {count}
            </span>
          </Link>
          <div className="shop-desktop-account">
            {signedIn ? (
              <details ref={account} className="shop-dropdown">
                <summary>
                  Konto <span aria-hidden="true">⌄</span>
                </summary>
                <div className="shop-menu">{accountLinks}</div>
              </details>
            ) : (
              <>
                <Link href="/anmelden">Anmelden</Link>
                <Link className="shop-outline" href="/registrieren">
                  Registrieren
                </Link>
              </>
            )}
          </div>
          <details className="shop-dropdown shop-mobile-menu" ref={mobile}>
            <summary aria-label="Menü öffnen">
              <span className="shop-burger" aria-hidden="true">
                ☰
              </span>
            </summary>
            <div className="shop-menu">
              {categoryLinks}
              <hr />
              {signedIn ? (
                accountLinks
              ) : (
                <>
                  <Link href="/anmelden" onClick={closeMenus}>
                    Anmelden
                  </Link>
                  <Link href="/registrieren" onClick={closeMenus}>
                    Registrieren
                  </Link>
                </>
              )}
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}
