/** Pure aggregation for the admin overview and exports. No app imports. */

export type ReportItem = {
  scene: string;
  package: string;
  price: number;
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
  netAfterRefunds: number;
  average: number;
  /** Orders without stored tax: counted in gross, with tax treated as 0. */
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

function netOf(order: ReportOrder) {
  return order.total - (order.tax ?? 0);
}

function addToGroup<K>(map: Map<K, Group<K>>, key: K, order: ReportOrder) {
  const group = map.get(key) ?? { key, count: 0, gross: 0, net: 0, tax: 0, refunded: 0 };
  group.count += 1;
  group.gross += order.total;
  group.net += netOf(order);
  group.tax += order.tax ?? 0;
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
  let tax = 0;
  let refunds = 0;
  let netAfterRefunds = 0;
  let unknownTaxOrders = 0;

  for (const order of orders) {
    gross += order.total;
    tax += order.tax ?? 0;
    refunds += order.refundedAmount;
    if (order.tax === null) unknownTaxOrders += 1;

    const keptGross = order.total - order.refundedAmount;
    const keptTax =
      order.tax !== null && order.total > 0
        ? Math.round((order.tax * keptGross) / order.total)
        : 0;
    netAfterRefunds += keptGross - keptTax;

    addToGroup(countries, order.country, order);
    addToGroup(rates, rateOf(order), order);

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
    net: gross - tax,
    tax,
    refunds,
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
  net: number;
  tax: number;
  refunded: number;
};

/** One row per country and tax rate, for the OSS return. */
export function ossRows(all: ReportOrder[]): OssRow[] {
  const map = new Map<string, OssRow>();
  for (const order of all.filter(isCounted)) {
    const rate = rateOf(order);
    const id = `${order.country ?? ""}|${rate ?? ""}`;
    const row =
      map.get(id) ??
      { country: order.country, rate, count: 0, gross: 0, net: 0, tax: 0, refunded: 0 };
    row.count += 1;
    row.gross += order.total;
    row.net += netOf(order);
    row.tax += order.tax ?? 0;
    row.refunded += order.refundedAmount;
    map.set(id, row);
  }
  return [...map.values()].sort(
    (a, b) => compareKeys(a.country, b.country) || compareKeys(a.rate, b.rate),
  );
}
