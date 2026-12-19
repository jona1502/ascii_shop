import { AuthForm } from "./auth-form";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{
    bestaetigt?: string;
    passwort?: string;
    error?: string;
  }>;
}) {
  const { bestaetigt, passwort, error } = await searchParams;
  const session = await getSession();
  if (session?.user.emailVerified) redirect("/konto");
  const verified = bestaetigt === "1" && !error;

  return (
    <main className="mx-auto max-w-md space-y-5 px-5 py-14">
      <h1 className="text-3xl font-semibold">Anmelden</h1>
      {verified && <p role="status">Deine E-Mail-Adresse wurde bestätigt.</p>}
      {error && (
        <p role="status">Der Bestätigungslink ist ungültig oder abgelaufen.</p>
      )}
      {passwort === "1" && (
        <p role="status">Dein neues Passwort wurde gespeichert.</p>
      )}
      <AuthForm mode="login" />
    </main>
  );
}
