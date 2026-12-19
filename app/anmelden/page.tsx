import { Toast } from "@/components/toast";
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
    <main className="wrap max-w-[400px] space-y-6 py-12 md:py-24">
      <h1>Anmelden</h1>
      {error && (
        <p role="alert" className="text-sm text-danger">
          Der Bestätigungslink ist ungültig oder abgelaufen.
        </p>
      )}
      <Toast
        message={
          verified
            ? "Deine E-Mail-Adresse wurde bestätigt."
            : passwort === "1"
              ? "Dein neues Passwort wurde gespeichert."
              : ""
        }
      />
      <AuthForm mode="login" />
    </main>
  );
}
