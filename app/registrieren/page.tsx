import { AuthForm } from "@/app/anmelden/auth-form";

export default function RegisterPage() {
  return (
    <main className="mx-auto max-w-md space-y-5 px-5 py-14">
      <h1 className="text-3xl font-semibold">Registrieren</h1>
      <AuthForm mode="register" />
    </main>
  );
}
