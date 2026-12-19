import { AuthForm } from "@/app/anmelden/auth-form";

export default function RegisterPage() {
  return (
    <main className="wrap max-w-[400px] space-y-6 py-12 md:py-24">
      <h1>Registrieren</h1>
      <AuthForm mode="register" />
    </main>
  );
}
