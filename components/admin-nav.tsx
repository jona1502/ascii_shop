"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const adminLinks = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/traffic", label: "Traffic" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/custom", label: "Custom orders" },
  { href: "/admin/customers", label: "Customers" },
  { href: "/admin/withdrawals", label: "Withdrawals" },
  { href: "/admin/catalog", label: "Catalog" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/discounts", label: "Discounts" },
  { href: "/admin/exports", label: "Exports" },
  { href: "/admin/audit", label: "Audit log" },
  { href: "/admin/sessions", label: "Sessions" },
  { href: "/admin/settings", label: "Settings" },
] as const;

function isActive(pathname: string, href: string) {
  return href === "/admin"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** Sidebar on desktop, wrapping tabs on mobile. */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Admin"
      className="flex flex-wrap gap-1 p-1 border-b border-line pb-2 md:w-48 md:shrink-0 md:flex-col md:flex-nowrap md:border-b-0 md:p-0"
    >
      {adminLinks.map(({ href, label }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-sm px-3 py-2 text-sm font-medium hover:no-underline ${
              active
                ? "bg-action text-on-action"
                : "text-ink-mute hover:bg-surface hover:text-ink"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
