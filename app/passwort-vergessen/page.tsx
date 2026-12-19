import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/app/anmelden/auth-form";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return (
    <AuthShell
      title={token ? "Neues Passwort wählen" : "Passwort vergessen"}
      subtitle={
        token
          ? "Gib dein neues Passwort ein."
          : "Wir senden dir einen Link zum Zurücksetzen."
      }
    >
      {error && (
        <p role="alert" className="text-sm text-danger">
          Der Link ist ungültig oder abgelaufen. Fordere einen neuen Link an.
        </p>
      )}
      <AuthForm mode={token && !error ? "reset" : "request"} token={token} />
    </AuthShell>
  );
}
