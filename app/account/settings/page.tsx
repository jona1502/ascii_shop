import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AccountForms } from "./forms";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Account settings", robots: noindex };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/sign-in");
  const { error } = await searchParams;

  return (
    <main className="wrap max-w-[400px] space-y-6 py-12 md:py-24">
      <Link href="/account" className="inline-block py-1 underline">
        Back to orders
      </Link>
      <h1>Settings</h1>
      {error && (
        <p role="alert" className="text-sm text-danger">
          The confirmation link is invalid or has expired.
        </p>
      )}
      <AccountForms name={session.user.name} email={session.user.email} />
    </main>
  );
}
