"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { rememberCampaign } from "@/lib/campaign-memory";

/** Never reported from the browser; the server rejects them as well. */
const privatePaths = /^\/(admin|account|download)(\/|$)/;

/**
 * Reports each visited page once for the visit statistics. Only the pathname
 * is sent, never the query. The one exception is a campaign name from the
 * fixed list in `?from=`, sent once with the first page. Nothing is stored in
 * the browser.
 */
export function PageViewTracker() {
  const pathname = usePathname();
  // Survives the repeated effect of React strict mode.
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (last.current === pathname) return;
    const landing = last.current === null;
    last.current = pathname;
    const channel = landing ? rememberCampaign(window.location.search) : null;
    if (privatePaths.test(pathname)) return;
    fetch("/api/page-view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname, ...(channel && { channel }) }),
      keepalive: true,
    }).catch(() => {
      // Statistics must never disturb the page.
    });
  }, [pathname]);

  return null;
}
