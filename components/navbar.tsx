"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { nextMenuIndex } from "@/lib/menu-keys";

export function Brand() {
  return (
    <Link href="/" className="shop-brand" aria-label="ASCII Shop, home">
      ascii_shop
    </Link>
  );
}

/** Escape closes a menu and returns to its button, arrows move inside it. */
function menuKeys(event: KeyboardEvent<HTMLDetailsElement>) {
  const menu = event.currentTarget;
  if (!menu.open) return;
  if (event.key === "Escape") {
    menu.open = false;
    menu.querySelector("summary")?.focus();
    return;
  }
  const items = [
    ...menu.querySelectorAll<HTMLElement>(".shop-menu :is(a, button)"),
  ];
  const next = nextMenuIndex(
    event.key,
    items.indexOf(document.activeElement as HTMLElement),
    items.length,
  );
  if (next === null) return;
  event.preventDefault();
  items[next].focus();
}

/** An open menu would hide what the focus moved on to. */
function closeOnLeave(event: FocusEvent<HTMLDetailsElement>) {
  const next = event.relatedTarget;
  if (next && !event.currentTarget.contains(next))
    event.currentTarget.open = false;
}

export function Navbar({
  count,
  signedIn,
  admin = false,
  categories,
}: {
  count: number;
  signedIn: boolean;
  admin?: boolean;
  categories: { slug: string; name: string }[];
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

  const categoryLinks = categories.map(({ slug, name }) => {
    const href = `/category/${slug}`;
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
      {admin && (
        <Link href="/admin" onClick={closeMenus}>
          Admin
        </Link>
      )}
      <Link href="/account" onClick={closeMenus}>
        Orders
      </Link>
      <Link href="/account/settings" onClick={closeMenus}>
        Settings
      </Link>
      <button type="button" onClick={signOut}>
        Sign out
      </button>
      {logoutError && <p role="status">Sign out failed.</p>}
    </>
  );

  return (
    <header className="shop-header">
      <nav className="wrap shop-nav" aria-label="Main navigation">
        <Brand />
        <div className="shop-nav-categories">{categoryLinks}</div>
        <div className="shop-nav-actions">
          <Link
            className="shop-cart"
            href="/cart"
            aria-label={`Cart with ${count} ${count === 1 ? "item" : "items"}`}
          >
            <svg
              className="shop-cart-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 3h3l3 13h11l3-9H6" />
              <circle cx="9" cy="21" r="1" />
              <circle cx="18" cy="21" r="1" />
            </svg>
            <span className="shop-cart-count" aria-hidden="true">
              {count}
            </span>
          </Link>
          <div className="shop-desktop-account">
            {signedIn ? (
              <details
                ref={account}
                className="shop-dropdown"
                onKeyDown={menuKeys}
                onBlur={closeOnLeave}
              >
                <summary>
                  Account <span aria-hidden="true">⌄</span>
                </summary>
                <div className="shop-menu">{accountLinks}</div>
              </details>
            ) : (
              <>
                <Link href="/sign-in">Sign in</Link>
                <Link className="btn-secondary" href="/sign-up">
                  Sign up
                </Link>
              </>
            )}
          </div>
          <details
            className="shop-dropdown shop-mobile-menu"
            ref={mobile}
            onKeyDown={menuKeys}
            onBlur={closeOnLeave}
          >
            <summary aria-label="Menu">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                width="22"
                height="22"
                aria-hidden="true"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </summary>
            <div className="shop-menu">
              {categoryLinks}
              <hr />
              {signedIn ? (
                accountLinks
              ) : (
                <>
                  <Link href="/sign-in" onClick={closeMenus}>
                    Sign in
                  </Link>
                  <Link href="/sign-up" onClick={closeMenus}>
                    Sign up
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
