import { AuthForm } from "@/app/anmelden/auth-form";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return (
    <main className="mx-auto max-w-md space-y-5 px-5 py-14">
      <h1 className="text-3xl font-semibold">
        {token ? "Neues Passwort wählen" : "Passwort vergessen"}
      </h1>
      {error && (
        <p role="status">
          Der Link ist ungültig oder abgelaufen. Fordere einen neuen Link an.
        </p>
      )}
      <AuthForm mode={token && !error ? "reset" : "request"} token={token} />
    </main>
  );
}
