import { AuthForm } from "@/app/anmelden/auth-form";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return (
    <main className="wrap max-w-[400px] space-y-6 py-12 md:py-24">
      <h1>{token ? "Neues Passwort wählen" : "Passwort vergessen"}</h1>
      {error && (
        <p role="alert" className="text-sm text-danger">
          Der Link ist ungültig oder abgelaufen. Fordere einen neuen Link an.
        </p>
      )}
      <AuthForm mode={token && !error ? "reset" : "request"} token={token} />
    </main>
  );
}
