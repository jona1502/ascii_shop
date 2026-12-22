// Pure rules for the quantity discount and for splitting a discount code over
// the items of an order. No imports, so the tests load this file directly.

export const priceChangedMessage =
  "The price has changed. Please check the new total and try again.";

/** "From `quantity` scenes on, `percent` off every scene." */
export type DiscountStep = { quantity: number; percent: number };

export const maxSteps = 5;
export const minQuantity = 2;
/** The most items a cart takes. */
export const maxQuantity = 40;
export const maxPercent = 90;
/** Stripe's smallest charge in EUR, in cents. */
export const minimumCharge = 50;

const whole = (value: unknown, from: number, to: number): value is number =>
  Number.isInteger(value) &&
  (value as number) >= from &&
  (value as number) <= to;

/**
 * The steps as stored or sent, or null unless quantities and percentages are
 * whole numbers in range that both grow from step to step.
 */
export function parseSteps(value: unknown): DiscountStep[] | null {
  if (!Array.isArray(value) || value.length > maxSteps) return null;
  const steps: DiscountStep[] = [];
  for (const item of value) {
    const { quantity, percent } = (item ?? {}) as Record<string, unknown>;
    const previous = steps.at(-1);
    if (
      !whole(quantity, (previous?.quantity ?? minQuantity - 1) + 1, maxQuantity) ||
      !whole(percent, (previous?.percent ?? 0) + 1, maxPercent)
    )
      return null;
    steps.push({ quantity, percent });
  }
  return steps;
}

/** "15% off from 3 scenes", for every place that names a step. */
export function stepText({ quantity, percent }: DiscountStep) {
  return `${percent}% off from ${quantity} scenes`;
}

/** What an order's discount consists of, or null if it had none. */
export function discountText(order: {
  discount?: number | null;
  codeDiscount?: number | null;
  discountCode?: string | null;
  discountPercent?: number | null;
}) {
  if (!order.discount) return null;
  const parts = [
    order.discountPercent
      ? `${order.discountPercent}% quantity discount`
      : null,
    order.codeDiscount
      ? order.discountCode
        ? `code ${order.discountCode}`
        : "discount code"
      : null,
  ].filter(Boolean);
  return parts.length ? `Discount (${parts.join(", ")})` : "Discount";
}

/** What the cart says about the next step. */
export function nextStepText({
  missing,
  percent,
}: {
  missing: number;
  percent: number;
}) {
  return `Add ${missing} more ${missing === 1 ? "scene" : "scenes"} to get ${percent}% off every scene.`;
}

const add = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

/**
 * What a checkout of these scene prices costs, in cents. Every cart entry
 * counts as one scene, so the day and the night scene of one motif are two.
 *
 * Each price is reduced on its own and rounded down, so the discount is never
 * less than the percentage says. No price drops below 1 cent, and a discount
 * never takes a payable total below Stripe's smallest charge.
 */
export function quote(
  listPrices: readonly number[],
  steps: readonly DiscountStep[],
) {
  const count = listPrices.length;
  const step = steps.filter((entry) => entry.quantity <= count).at(-1);
  const following = steps.find((entry) => entry.quantity > count);
  const percent = step?.percent ?? 0;
  const prices = listPrices.map((price) =>
    percent
      ? Math.max(1, Math.floor((price * (100 - percent)) / 100))
      : price,
  );
  const subtotal = add(listPrices);
  let missing = Math.min(subtotal, minimumCharge) - add(prices);
  for (let index = 0; missing > 0; index++) {
    const raise = Math.min(missing, listPrices[index] - prices[index]);
    prices[index] += raise;
    missing -= raise;
  }
  const total = add(prices);
  return {
    prices,
    subtotal,
    total,
    discount: subtotal - total,
    percent,
    /** The step in effect, or null. */
    step: step ?? null,
    next:
      following && count
        ? { missing: following.quantity - count, percent: following.percent }
        : null,
  };
}

/**
 * Splits `amount` over items in proportion to their prices, to the cent: the
 * cents left by rounding go to the largest remainders, ties to the first item.
 * No item gets more than its price.
 */
export function allocateDiscount(
  amount: number,
  weights: readonly number[],
): number[] {
  const sum = add(weights);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > sum)
    throw new Error("The discount does not fit the items.");
  if (!amount) return weights.map(() => 0);
  // BigInt: the product of two amounts can leave the safe integers.
  const parts = weights.map((weight, index) => {
    const product = BigInt(amount) * BigInt(weight);
    return {
      index,
      share: Number(product / BigInt(sum)),
      rest: Number(product % BigInt(sum)),
    };
  });
  const shares = parts.map((part) => part.share);
  const left = amount - add(shares);
  for (const { index } of parts
    .sort((a, b) => b.rest - a.rest || a.index - b.index)
    .slice(0, left))
    shares[index] += 1;
  return shares;
}

/**
 * Checks a payment against its lines and splits the discount code over them.
 * `discount` is `total_details.amount_discount` of the signed session, and the
 * only reduction accepted: null unless lines minus discount is exactly the
 * amount paid.
 */
export function settlePayment(
  lines: readonly { price: number; listPrice: number }[],
  total: number,
  discount: number,
) {
  const charged = lines.map((line) => line.price);
  const sum = add(charged);
  if (
    !whole(discount, 0, sum) ||
    !Number.isSafeInteger(total) ||
    sum - discount !== total
  )
    return null;
  const shares = allocateDiscount(discount, charged);
  return {
    paid: charged.map((price, index) => price - shares[index]),
    codeDiscount: discount,
    /** Everything off the list prices, quantity discount included. */
    discount: add(lines.map((line) => line.listPrice)) - total,
  };
}
