import { AuthShell } from "@/components/auth-shell";
import { Toast } from "@/components/toast";
import { AuthForm } from "./auth-form";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{
    verified?: string;
    password?: string;
    error?: string;
  }>;
}) {
  const { verified: verifiedParam, password, error } = await searchParams;
  const session = await getSession();
  if (session?.user.emailVerified) redirect("/account");
  const verified = verifiedParam === "1" && !error;

  return (
    <AuthShell title="Anmelden" subtitle="Willkommen zurück.">
      {error && (
        <p role="alert" className="text-sm text-danger">
          Der Bestätigungslink ist ungültig oder abgelaufen.
        </p>
      )}
      <Toast
        message={
          verified
            ? "Deine E-Mail-Adresse wurde bestätigt."
            : password === "1"
              ? "Dein neues Passwort wurde gespeichert."
              : ""
        }
      />
      <AuthForm mode="login" />
    </AuthShell>
  );
}
