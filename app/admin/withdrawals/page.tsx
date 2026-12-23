import type { Metadata } from "next";
import Link from "next/link";
import { WithdrawalCard } from "@/components/admin-withdrawal";
import { requireAdmin } from "@/lib/admin";
import { parsePage } from "@/lib/customer-rules";
import { listWithdrawals } from "@/lib/withdrawal-admin";
import { parseStatus, type AdminStatus } from "@/lib/withdrawal-rules";

export const metadata: Metadata = { title: "Admin · Withdrawals" };

const filters: [AdminStatus, string][] = [
  ["open", "Open"],
  ["handled", "Handled"],
  ["all", "All"],
];

function href(status: AdminStatus, page: number) {
  const params = new URLSearchParams();
  if (status !== "open") params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/admin/withdrawals?${text}` : "/admin/withdrawals";
}

export default async function AdminWithdrawalsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string | string[];
    page?: string | string[];
  }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const status = parseStatus(params.status);
  const { withdrawals, total, page, pages } = await listWithdrawals(
    status,
    parsePage(params.page),
  );

  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Withdrawals</h1>
        <p className="text-ink-mute">
          {total} {total === 1 ? "declaration" : "declarations"}. Nothing is
          refunded automatically: refund on the order page.
        </p>
      </header>

      <nav aria-label="Status" className="flex flex-wrap gap-2">
        {filters.map(([value, label]) => (
          <Link
            key={value}
            href={href(value, 1)}
            aria-current={value === status ? "page" : undefined}
            className={value === status ? "btn" : "btn-secondary"}
          >
            {label}
          </Link>
        ))}
      </nav>

      {withdrawals.length === 0 ? (
        <p className="text-ink-mute">No declarations.</p>
      ) : (
        <ul className="space-y-4">
          {withdrawals.map((withdrawal) => (
            <WithdrawalCard
              key={withdrawal.id}
              withdrawal={withdrawal}
              orderLink
            />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {page > 1 && (
            <Link href={href(status, page - 1)} className="btn-secondary">
              Previous
            </Link>
          )}
          <span className="text-ink-mute">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link href={href(status, page + 1)} className="btn-secondary">
              Next
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
