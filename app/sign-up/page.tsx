import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/app/sign-in/auth-form";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Sign up", robots: noindex };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Sign up"
      subtitle="Create an account and find your downloads anytime."
    >
      <AuthForm mode="register" />
    </AuthShell>
  );
}
