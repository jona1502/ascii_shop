import { AuthShell } from "@/components/auth-shell";
import { Toast } from "@/components/toast";
import { AuthForm } from "./auth-form";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Sign in", robots: noindex };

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
    <AuthShell title="Sign in" subtitle="Welcome back.">
      {error && (
        <p role="alert" className="text-sm text-danger">
          The confirmation link is invalid or has expired.
        </p>
      )}
      <Toast
        message={
          verified
            ? "Your email address has been confirmed."
            : password === "1"
              ? "Your new password has been saved."
              : ""
        }
      />
      <AuthForm mode="login" />
    </AuthShell>
  );
}
