import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/app/sign-in/auth-form";

export default function RegisterPage() {
  return (
    <AuthShell
      title="Registrieren"
      subtitle="Konto anlegen und Downloads jederzeit wiederfinden."
    >
      <AuthForm mode="register" />
    </AuthShell>
  );
}
