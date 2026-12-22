import { adminRoute } from "@/lib/admin-action";
import { MAX_REPORT_ORDERS, ossRows } from "@/lib/report";
import { itemsCsv, ordersCsv, ossCsv } from "@/lib/report-csv";
import { loadReportOrders } from "@/lib/report-data";
import { parsePeriod } from "@/lib/report-period";

const builders = {
  orders: ordersCsv,
  oss: (orders: Parameters<typeof ordersCsv>[0]) => ossCsv(ossRows(orders)),
  items: itemsCsv,
} as const;

type Kind = keyof typeof builders;

function isKind(value: string): value is Kind {
  return Object.hasOwn(builders, value);
}

/** GET /api/admin/exports/{orders|oss|items}?period=… or ?from=…&to=… */
export const GET = adminRoute(async ({ request, params, audit }) => {
  const url = new URL(request.url);
  const kind = params.kind;
  if (typeof kind !== "string" || !isKind(kind)) return Response.json({ error: "Unknown export." }, { status: 404 });

  const period = parsePeriod({
    period: url.searchParams.get("period") ?? undefined,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  });
  const { orders, tooLarge } = await loadReportOrders(period);
  if (tooLarge) {
    return Response.json(
      {
        error: `This period has more than ${MAX_REPORT_ORDERS} orders. Period too large, narrow it.`,
      },
      { status: 413 },
    );
  }
  const csv = builders[kind](orders);

  await audit({
    action: `export.${kind}`,
    targetType: "export",
    after: { from: period.fromDay, to: period.toDay, orders: orders.length },
  });

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${period.fromDay}_${period.toDay}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}, { freshCode: true });
