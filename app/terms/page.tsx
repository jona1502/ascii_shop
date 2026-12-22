import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  path: "/terms",
  title: "Terms and Conditions",
});

export default function LegalPage() {
  return (
    <main className="wrap space-y-6 py-16">
      <h1>Terms and Conditions</h1>
      <p className="text-sm text-ink-mute">Placeholder</p>
      <p>
        The terms and conditions for purchasing digital content will be
        published here before the shop launches. Replace with lawyer-approved or
        generated text.
      </p>
    </main>
  );
}
