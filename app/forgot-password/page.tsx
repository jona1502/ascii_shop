import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/app/sign-in/auth-form";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  return (
    <AuthShell
      title={token ? "Reset password" : "Forgot password"}
      subtitle={
        token
          ? "Enter your new password."
          : "We'll email you a link to reset it."
      }
    >
      {error && (
        <p role="alert" className="text-sm text-danger">
          The link is invalid or has expired. Request a new link.
        </p>
      )}
      <AuthForm mode={token && !error ? "reset" : "request"} token={token} />
    </AuthShell>
  );
}
