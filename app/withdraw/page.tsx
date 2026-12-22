import Link from "next/link";
import { notFound } from "next/navigation";
import { noindex } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { supportEmail } from "@/lib/support";
import { WithdrawForm } from "./withdraw-form";

export const metadata = { title: "Withdraw from contract", robots: noindex };
export const dynamic = "force-dynamic";

export default async function WithdrawPage() {
  if (!(await getSettings()).withdrawalFunction) notFound();
  return (
    <main className="wrap max-w-xl space-y-8 py-16">
      <header className="space-y-3">
        <h1>Withdraw from contract</h1>
        <p className="text-ink-mute">
          Declare here that you withdraw from a purchase. You do not need an
          account. See{" "}
          <Link href="/withdrawal" className="underline underline-offset-4">
            Right of Withdrawal
          </Link>{" "}
          for when this right applies.
        </p>
      </header>
      <WithdrawForm support={supportEmail(process.env.SUPPORT_EMAIL)} />
    </main>
  );
}
