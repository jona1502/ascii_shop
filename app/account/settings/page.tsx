import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { findUnfulfilled } from "@/lib/custom-order-erase";
import { customDeletionMessage } from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import { supportEmail } from "@/lib/support";
import { AccountForms } from "./forms";
import { noindex } from "@/lib/seo";

export const metadata = { title: "Account settings", robots: noindex };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/sign-in");
  const { error } = await searchParams;
  const waiting = await findUnfulfilled(prisma, { userId: session.user.id });
  const support = supportEmail(process.env.SUPPORT_EMAIL);

  return (
    <main className="wrap account-main">
      <h1>Settings</h1>
      {error && (
        <p role="alert" className="text-sm text-danger">
          The confirmation link is invalid or has expired.
        </p>
      )}
      <AccountForms
        name={session.user.name}
        email={session.user.email}
        deletionBlocked={
          waiting.length > 0 && (
            <>
              <p className="text-sm">{customDeletionMessage}</p>
              <p className="flex flex-wrap gap-4 text-sm">
                <Link href="/account/custom" className="underline">
                  Your custom orders
                </Link>
                {support && (
                  <a href={`mailto:${support}`} className="underline">
                    {support}
                  </a>
                )}
              </p>
            </>
          )
        }
      />
    </main>
  );
}
