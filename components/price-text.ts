const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});
export function priceText(cents: number) {
  return currency.format(cents / 100);
}
