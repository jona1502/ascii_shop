"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSignOut } from "@/components/use-sign-out";

const pages = [
  { href: "/account", label: "My wallpapers" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/settings", label: "Settings" },
];

const customPage = { href: "/account/custom", label: "Custom orders" };

export function AccountHeader({
  email,
  hasCustomOrders,
}: {
  email: string;
  hasCustomOrders: boolean;
}) {
  const pathname = usePathname();
  const links = hasCustomOrders
    ? [...pages.slice(0, 2), customPage, ...pages.slice(2)]
    : pages;
  const { signOut, failed } = useSignOut();
  return (
    <div className="wrap account-header">
      <div className="account-user">
        <p>
          Signed in as <span className="text-ink">{email}</span>
        </p>
        <button type="button" onClick={signOut}>
          Sign out
        </button>
      </div>
      {failed && (
        <p role="status" className="text-sm text-danger">
          Sign out failed.
        </p>
      )}
      <nav className="account-nav" aria-label="Account">
        {links.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={
              pathname === href ||
              (href === customPage.href && pathname.startsWith(`${href}/`))
                ? "page"
                : undefined
            }
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
