import type { ReactNode } from "react";
import { AsciiCity } from "@/components/ascii-city";

/**
 * Two-column layout for sign-in, sign-up and password pages:
 * form on the left, ASCII city art on the right (from 1024px up).
 * Below 1024px the art becomes a short strip above the form.
 */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-[calc(100dvh-64px)] flex-col lg:flex-row">
      <div
        aria-hidden="true"
        className="relative order-first h-40 shrink-0 overflow-hidden border-b border-line bg-surface lg:order-last lg:h-auto lg:w-[54%] lg:border-b-0 lg:border-l"
      >
        <AsciiCity className="absolute inset-0" />
        <span className="absolute bottom-3 right-4 font-mono text-xs text-ink-faint">
          night_city.txt
        </span>
      </div>
      <div className="flex flex-1 items-center justify-center px-4 py-12 sm:px-8 lg:px-16 lg:py-16">
        <div className="w-full max-w-[400px] space-y-6">
          <div className="space-y-2">
            <p className="font-mono text-sm text-ink-mute">
              {`> ${title.toLowerCase()}`}
            </p>
            <h1>{title}</h1>
            {subtitle && <p className="text-ink-mute">{subtitle}</p>}
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
