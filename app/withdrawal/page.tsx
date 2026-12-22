import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  path: "/withdrawal",
  title: "Right of Withdrawal",
});

export default function LegalPage() {
  return (
    <main className="wrap space-y-6 py-16">
      <h1>Right of Withdrawal</h1>
      <p className="text-sm text-ink-mute">Placeholder</p>
      <p>
        The withdrawal policy will appear here before the shop launches. Note:
        for digital content, the right of withdrawal expires once delivery
        begins with the customer’s consent. Replace with lawyer-approved or
        generated text.
      </p>
    </main>
  );
}
