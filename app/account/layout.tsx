import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "@/lib/auth";
import { AccountHeader } from "./account-header";

export default async function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/sign-in");
  return (
    <>
      <AccountHeader email={session.user.email} />
      {children}
    </>
  );
}
