import { jsonLdText } from "@/lib/structured-data";

/**
 * Structured data as a data block, which no script policy applies to. Renders
 * nothing for null.
 */
export function JsonLd({ data }: { data: object | null }) {
  if (!data) return null;
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLdText(data) }}
    />
  );
}
