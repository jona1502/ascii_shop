"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function ClearGuestCart({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  useEffect(() => {
    void fetch("/api/cart/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    })
      .then((response) => {
        if (response.status === 200) router.refresh();
      })
      .catch(() => {
        // A reload will retry if the browser went offline after payment.
      });
  }, [router, sessionId]);
  return null;
}
