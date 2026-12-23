import type { ReactNode } from "react";
import type { LegalText } from "@/content/legal";
import { publishable } from "@/lib/legal-rules";

/** A legal page: the approved text, or the placeholder until there is one. */
export function LegalPage({
  title,
  text,
  children,
}: {
  title: string;
  text: LegalText | null;
  children: ReactNode;
}) {
  const approved = publishable(text);
  return (
    <main className="wrap space-y-6 py-16">
      <h1>{title}</h1>
      {approved ? (
        <>
          <p className="text-sm text-ink-mute">Version {approved.version}</p>
          {approved.sections.map(({ heading, paragraphs }, index) => (
            <section key={index} className="max-w-[70ch] space-y-4">
              {heading && <h2 className="text-lg font-semibold">{heading}</h2>}
              {paragraphs.map((line, at) => (
                <p key={at} className="break-words">
                  {line}
                </p>
              ))}
            </section>
          ))}
        </>
      ) : (
        <>
          <p className="text-sm text-ink-mute">Placeholder</p>
          {children}
        </>
      )}
    </main>
  );
}
