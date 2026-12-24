import { LegalPage } from "@/components/legal-page";
import { legalTexts } from "@/content/legal";
import { noindex, pageMetadata } from "@/lib/seo";

// It names the seller, a private person.
export const metadata = {
  ...pageMetadata({
    path: "/terms",
    title: "Terms and Conditions",
  }),
  robots: noindex,
};

// The seller data is only known at runtime.
export const dynamic = "force-dynamic";

export default function TermsPage() {
  return (
    <LegalPage title="Terms and Conditions" text={legalTexts.terms}>
      <p>
        The terms and conditions for purchasing digital content will be
        published here before the shop launches. Replace with lawyer-approved or
        generated text.
      </p>
    </LegalPage>
  );
}
