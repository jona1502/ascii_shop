type SessionLike = {
  amount_total?: number | null;
  currency?: string | null;
  payment_intent?: string | { id: string } | null;
  customer_details?: { address?: { country?: string | null } | null } | null;
  total_details?: { amount_tax?: number | null } | null;
};

/** Order columns derived from a Stripe Checkout Session. Unknown values are null. */
export function orderFieldsFromSession(session: SessionLike) {
  const intent = session.payment_intent;
  const country = session.customer_details?.address?.country?.toUpperCase();
  const taxValue = session.total_details?.amount_tax;
  const tax = Number.isSafeInteger(taxValue) ? (taxValue as number) : null;
  const total = session.amount_total;
  return {
    paymentIntentId: (typeof intent === "string" ? intent : intent?.id) || null,
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    tax,
    subtotal:
      tax !== null && typeof total === "number" && Number.isSafeInteger(total)
        ? total - tax
        : null,
    currency: session.currency?.toLowerCase() || "eur",
  };
}
