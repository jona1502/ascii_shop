"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Signs out and goes to the home page; `failed` says that it did not work. */
export function useSignOut(onSignedOut?: () => void) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setFailed(false);
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setFailed(true);
        return;
      }
      onSignedOut?.();
      router.replace("/");
      router.refresh();
    } catch {
      setFailed(true);
    }
  }

  return { signOut, failed };
}
