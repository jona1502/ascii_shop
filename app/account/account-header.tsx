"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSignOut } from "@/components/use-sign-out";

const pages = [
  { href: "/account", label: "My wallpapers" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/settings", label: "Settings" },
];

export function AccountHeader({ email }: { email: string }) {
  const pathname = usePathname();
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
        {pages.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={
              pathname === href ||
              // The page of one custom order belongs to its order.
              (href === "/account/orders" &&
                pathname.startsWith("/account/custom/"))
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
