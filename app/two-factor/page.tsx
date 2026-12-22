import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { getSession } from "@/lib/auth";
import { safeReturnPath } from "@/lib/return-path";
import { noindex } from "@/lib/seo";
import { pendingSignInUser } from "@/lib/two-factor";
import { adminAccess, isFreshCode } from "@/lib/two-factor-rules";
import { CodeForm } from "./code-form";
import { SetupForm } from "./setup-form";

export const metadata = { title: "Two-factor sign-in", robots: noindex };

/**
 * The second step of the sign-in, the setup an admin has to finish before the
 * admin area opens, and the repeated check before sensitive actions. It lives
 * outside /admin because the guard there sends visitors here.
 */
export default async function TwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const next = safeReturnPath((await searchParams).next, "/admin");
  const session = await getSession();
  const access = adminAccess(session);
  if (access === "forbidden") notFound();
  if (access === "guest" && !(await pendingSignInUser(await headers()))) {
    redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  }
  if (access === "ok" && isFreshCode(session!.session.twoFactorVerifiedAt)) {
    redirect(next);
  }

  if (access === "setup") {
    return (
      <AuthShell
        title="Set up two-factor sign-in"
        subtitle="The admin area needs a code from your phone in addition to your password."
      >
        <SetupForm next={next} />
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title={access === "ok" ? "Confirm it's you" : "Enter your code"}
      subtitle={
        access === "ok"
          ? "This action needs a current code."
          : "Open your authenticator app."
      }
    >
      <CodeForm next={next} signingIn={access === "guest"} />
    </AuthShell>
  );
}
