import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  path: "/imprint",
  title: "Imprint",
});

export default function LegalPage() {
  return (
    <main className="wrap space-y-6 py-16">
      <h1>Imprint</h1>
      <p className="text-sm text-ink-mute">Placeholder</p>
      <p>
        Provider identification and contact details will be published here
        before the shop launches. Replace with lawyer-approved or generated
        text.
      </p>
    </main>
  );
}
