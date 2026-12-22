import { isTestSession } from "@/lib/stripe-mode";

/** Marks an order that was paid in Stripe test mode. */
export function TestLabel({ sessionId }: { sessionId: string }) {
  if (!isTestSession(sessionId)) return null;
  return (
    <span className="mt-1 block w-fit rounded-sm border border-line px-1.5 py-0.5 font-sans text-xs font-medium text-ink-mute sm:mt-0 sm:ml-2 sm:inline">
      Test
    </span>
  );
}
