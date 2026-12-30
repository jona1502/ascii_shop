import type { Metadata } from "next";
import Link from "next/link";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import { parsePage, parseSearch } from "@/lib/customer-rules";
import { listCustomers } from "@/lib/customers";

export const metadata: Metadata = {
  title: "Admin · Customers",
  robots: { index: false, follow: false },
};

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

function href(query: string, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/admin/customers?${text}` : "/admin/customers";
}

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const query = parseSearch(params.q);
  const { customers, total, page, pages } = await listCustomers(
    query,
    parsePage(params.page),
  );

  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Customers</h1>
        <p className="text-ink-mute">
          {total} {total === 1 ? "account" : "accounts"}
          {query && ` matching “${query}”`}
        </p>
      </header>

      <form role="search" className="flex max-w-xl gap-2" action="/admin/customers">
        <label className="sr-only" htmlFor="customer-search">
          Search by email or name
        </label>
        <input
          id="customer-search"
          className="field"
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search by email or name"
          maxLength={100}
        />
        <button className="btn">Search</button>
        {query && (
          <Link href="/admin/customers" className="btn-secondary">
            Clear
          </Link>
        )}
      </form>

      {customers.length === 0 ? (
        <p className="text-ink-mute">No customers found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-ink-mute">
              <tr>
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">Verified</th>
                <th className="py-2 pr-4 font-medium">Banned</th>
                <th className="py-2 pr-4 font-medium">Created</th>
                <th className="py-2 pr-4 text-right font-medium">Orders</th>
                <th className="py-2 text-right font-medium">Spent</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id} className="border-b border-line">
                  <td className="min-w-40 py-3 pr-4 break-all">
                    <Link
                      href={`/admin/customers/${customer.id}`}
                      className="font-medium underline"
                    >
                      {customer.email}
                    </Link>
                    {customer.role === "admin" && (
                      <span className="ml-2 text-ink-mute">admin</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">{customer.name || "—"}</td>
                  <td className="py-3 pr-4">
                    {customer.emailVerified ? "Yes" : "No"}
                  </td>
                  <td className="py-3 pr-4">{customer.banned ? "Yes" : "No"}</td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    {date.format(customer.createdAt)}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {customer.orderCount}
                  </td>
                  <td className="py-3 text-right tabular-nums">
                    {priceText(customer.spent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {page > 1 ? (
            <Link href={href(query, page - 1)} className="btn-secondary">
              Previous
            </Link>
          ) : (
            <span className="text-ink-faint">Previous</span>
          )}
          <span className="text-ink-mute">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={href(query, page + 1)} className="btn-secondary">
              Next
            </Link>
          ) : (
            <span className="text-ink-faint">Next</span>
          )}
        </nav>
      )}
    </main>
  );
}
