import Link from "next/link";
import { notFound } from "next/navigation";
import { noindex } from "@/lib/seo";
import { getReadableSettings } from "@/lib/settings";
import { supportEmail } from "@/lib/support";
import { WithdrawForm } from "./withdraw-form";

export const metadata = { title: "Withdraw from contract", robots: noindex };
export const dynamic = "force-dynamic";

export default async function WithdrawPage() {
  const settings = await getReadableSettings();
  // Unreadable is not "off": without JavaScript this page carries the answer to
  // a sent form.
  if (settings && !settings.withdrawalFunction) notFound();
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
