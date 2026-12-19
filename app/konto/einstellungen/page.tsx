import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AccountForms } from "./forms";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/anmelden");
  const { error } = await searchParams;

  return (
    <main className="mx-auto max-w-xl space-y-6 px-5 py-14">
      <Link href="/konto" className="underline">
        Zu den Bestellungen
      </Link>
      <h1 className="text-3xl font-semibold">Kontoeinstellungen</h1>
      {error && (
        <p role="status">Der Bestätigungslink ist ungültig oder abgelaufen.</p>
      )}
      <AccountForms name={session.user.name} email={session.user.email} />
    </main>
  );
}
