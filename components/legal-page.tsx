import type { ReactNode } from "react";
import type { LegalText } from "@/content/legal";
import { legalText } from "@/lib/legal-rules";
import { getSettings } from "@/lib/settings";

/** A legal page: the text, or the placeholder while something is missing. */
export async function LegalPage({
  title,
  text,
  children,
}: {
  title: string;
  text: LegalText | null;
  children: ReactNode;
}) {
  const { withdrawalFunction } = await getSettings();
  const shown = legalText(text, process.env, withdrawalFunction);
  return (
    <main className="wrap space-y-6 py-16">
      <h1>{title}</h1>
      {shown ? (
        <>
          <p className="text-sm text-ink-mute">Version {shown.version}</p>
          {shown.sections.map(({ heading, paragraphs }, index) => (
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
