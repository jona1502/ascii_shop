"use client";

import { usePathname } from "next/navigation";

/**
 * Advertises a discount code above every shop page, not in the admin. Black,
 * so it cannot be taken for the grey notice of the maintenance mode.
 */
export function PromoBanner({ text }: { text: string }) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;
  return (
    <aside
      aria-label="Offer"
      className="bg-action py-2 text-center text-sm font-medium text-on-action"
    >
      <p className="wrap break-words">{text}</p>
    </aside>
  );
}
