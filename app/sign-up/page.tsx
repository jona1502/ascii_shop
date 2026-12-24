import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/app/sign-in/auth-form";
import { safeReturnPath } from "@/lib/return-path";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Sign up", robots: noindex };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const next = safeReturnPath((await searchParams).next);
  return (
    <AuthShell
      title="Sign up"
      scene="sakura"
      subtitle="Create an account and find your downloads anytime."
    >
      <AuthForm mode="register" next={next} />
    </AuthShell>
  );
}
