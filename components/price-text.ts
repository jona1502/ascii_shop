const currency = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
});
export function priceText(cents: number) {
  return currency.format(cents / 100);
}
