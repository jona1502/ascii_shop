/** Pure aggregation for the admin overview and exports. No app imports. */

export type ReportItem = {
  scene: string;
  package: string;
  price: number;
  listPrice?: number | null;
  name: string | null;
};

export type ReportOrder = {
  id: string;
  createdAt: Date;
  email: string;
  paymentIntentId: string | null;
  status: string;
  country: string | null;
  /** Gross, tax inclusive, in cents. */
  total: number;
  subtotal: number | null;
  tax: number | null;
  currency: string;
  refundedAmount: number;
  discount?: number | null;
  discountCode?: string | null;
  items: ReportItem[];
};

export type Group<K> = {
  key: K;
  count: number;
  gross: number;
  net: number;
  tax: number;
  refunded: number;
};

export type Summary = {
  orders: number;
  gross: number;
  net: number;
  tax: number;
  refunds: number;
  /** Cents off the list prices, not part of `gross`. */
  discounts: number;
  netAfterRefunds: number;
  average: number;
  /** Orders without stored tax: counted in gross only, not in net or tax. */
  unknownTaxOrders: number;
  scenes: { scene: string; count: number; revenue: number }[];
  byCountry: Group<string | null>[];
  byRate: Group<number | null>[];
};

/** Standard VAT rates in the EU plus 0, used to snap derived rates. */
export const knownRates = [
  0, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27,
];
const RATE_TOLERANCE = 0.5;

/** Orders that never completed payment do not count towards revenue. */
export function isCounted(order: { status: string }) {
  return order.status !== "PENDING";
}

/** Tax rate in percent snapped to a known rate, or null when unknown. */
export function rateOf(order: {
  total: number;
  subtotal: number | null;
  tax: number | null;
}): number | null {
  if (order.tax === null) return null;
  const net = order.subtotal ?? order.total - order.tax;
  if (net <= 0) return null;
  const rate = (order.tax / net) * 100;
  let best: number | null = null;
  let bestDistance = Infinity;
  for (const known of knownRates) {
    const distance = Math.abs(known - rate);
    if (distance < bestDistance) {
      best = known;
      bestDistance = distance;
    }
  }
  return bestDistance <= RATE_TOLERANCE ? best : null;
}

/** Tax share of what is left after refunds, rounded proportionally. */
function keptTaxOf(order: ReportOrder, tax: number) {
  const keptGross = order.total - order.refundedAmount;
  return order.total > 0 ? Math.round((tax * keptGross) / order.total) : 0;
}

function addToGroup<K>(map: Map<K, Group<K>>, key: K, order: ReportOrder) {
  const group = map.get(key) ?? { key, count: 0, gross: 0, net: 0, tax: 0, refunded: 0 };
  group.count += 1;
  group.gross += order.total;
  if (order.tax !== null) {
    group.net += order.total - order.tax;
    group.tax += order.tax;
  }
  group.refunded += order.refundedAmount;
  map.set(key, group);
}

/** Null keys (unknown) sort last. */
function compareKeys(a: string | number | null, b: string | number | null) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

export function summarize(all: ReportOrder[]): Summary {
  const orders = all.filter(isCounted);
  const countries = new Map<string | null, Group<string | null>>();
  const rates = new Map<number | null, Group<number | null>>();
  const scenes = new Map<string, { scene: string; count: number; revenue: number }>();

  let gross = 0;
  let net = 0;
  let tax = 0;
  let refunds = 0;
  let discounts = 0;
  let netAfterRefunds = 0;
  let unknownTaxOrders = 0;

  for (const order of orders) {
    gross += order.total;
    refunds += order.refundedAmount;
    discounts += order.discount ?? 0;
    if (order.tax === null) {
      unknownTaxOrders += 1;
    } else {
      tax += order.tax;
      net += order.total - order.tax;
      netAfterRefunds +=
        order.total - order.refundedAmount - keptTaxOf(order, order.tax);
    }

    addToGroup(countries, order.country, order);
    // A free order has no tax rate.
    if (order.total) addToGroup(rates, rateOf(order), order);

    for (const item of order.items) {
      const scene = scenes.get(item.scene) ?? { scene: item.scene, count: 0, revenue: 0 };
      scene.count += 1;
      scene.revenue += item.price;
      scenes.set(item.scene, scene);
    }
  }

  return {
    orders: orders.length,
    gross,
    net,
    tax,
    refunds,
    discounts,
    netAfterRefunds,
    average: orders.length ? Math.round(gross / orders.length) : 0,
    unknownTaxOrders,
    scenes: [...scenes.values()].sort(
      (a, b) => b.count - a.count || b.revenue - a.revenue || a.scene.localeCompare(b.scene),
    ),
    byCountry: [...countries.values()].sort((a, b) => compareKeys(a.key, b.key)),
    byRate: [...rates.values()].sort((a, b) => compareKeys(a.key, b.key)),
  };
}

export type OssRow = {
  country: string | null;
  rate: number | null;
  count: number;
  gross: number;
  /** Null in the unknown bucket (orders without stored tax). */
  net: number | null;
  tax: number | null;
  refunded: number;
  taxRefunded: number | null;
  netAfterRefunds: number | null;
  /** True for the single bucket of orders without stored tax. */
  unknownTax: boolean;
};

const UNKNOWN_ID = "unknown-tax";

/**
 * One row per country and tax rate, for the OSS return. Orders without
 * stored tax only land in one unknown bucket, with gross and refunded.
 */
export function ossRows(all: ReportOrder[]): OssRow[] {
  const map = new Map<string, OssRow>();
  // Free orders have nothing to report.
  for (const order of all.filter((o) => isCounted(o) && o.total > 0)) {
    const unknownTax = order.tax === null;
    const rate = unknownTax ? null : rateOf(order);
    const country = unknownTax ? null : order.country;
    const id = unknownTax ? UNKNOWN_ID : `${country ?? ""}|${rate ?? ""}`;
    const row =
      map.get(id) ??
      {
        country,
        rate,
        count: 0,
        gross: 0,
        net: unknownTax ? null : 0,
        tax: unknownTax ? null : 0,
        refunded: 0,
        taxRefunded: unknownTax ? null : 0,
        netAfterRefunds: unknownTax ? null : 0,
        unknownTax,
      };
    row.count += 1;
    row.gross += order.total;
    row.refunded += order.refundedAmount;
    if (order.tax !== null) {
      const taxRefunded = order.tax - keptTaxOf(order, order.tax);
      row.net = (row.net ?? 0) + order.total - order.tax;
      row.tax = (row.tax ?? 0) + order.tax;
      row.taxRefunded = (row.taxRefunded ?? 0) + taxRefunded;
      row.netAfterRefunds =
        (row.netAfterRefunds ?? 0) + order.total - order.refundedAmount - (order.tax - taxRefunded);
    }
    map.set(id, row);
  }
  return [...map.values()].sort(
    (a, b) =>
      Number(a.unknownTax) - Number(b.unknownTax) ||
      compareKeys(a.country, b.country) ||
      compareKeys(a.rate, b.rate),
  );
}

/** Most orders a report or export loads into memory. */
export const MAX_REPORT_ORDERS = 50000;

/**
 * `rows` may hold one more than `max` (a probe row). Above the limit the
 * rows are dropped and the period is flagged as too large.
 */
export function capOrders<T>(rows: T[], max: number = MAX_REPORT_ORDERS) {
  return rows.length > max
    ? { orders: [] as T[], tooLarge: true }
    : { orders: rows, tooLarge: false };
}
