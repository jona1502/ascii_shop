import type { ReactNode } from "react";

/**
 * Two-column layout for sign-in, sign-up and password pages:
 * form on the left, ASCII city art on the right.
 */
export function AuthShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="wrap max-w-[400px] space-y-6 py-12 md:py-24">
      <h1>{title}</h1>
      {children}
    </main>
  );
}
