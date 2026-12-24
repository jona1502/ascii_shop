import { LegalPage } from "@/components/legal-page";
import { legalTexts } from "@/content/legal";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  path: "/withdrawal",
  title: "Right of Withdrawal",
});

// The seller data is only known at runtime.
export const dynamic = "force-dynamic";

export default function WithdrawalPage() {
  return (
    <LegalPage title="Right of Withdrawal" text={legalTexts.withdrawal}>
      <p>
        The withdrawal policy will appear here before the shop launches. Note:
        for digital content, the right of withdrawal expires once delivery
        begins with the customer’s consent. Replace with lawyer-approved or
        generated text.
      </p>
    </LegalPage>
  );
}
