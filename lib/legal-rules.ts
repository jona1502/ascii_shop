// Which legal text may be published or mailed. No runtime imports, so the
// tests load this file directly.
import type { LegalText } from "../content/legal.ts";
import { sellerDetails } from "./seller.ts";

type Env = Record<string, string | undefined>;
type Texts = { terms: LegalText | null; withdrawal: LegalText | null };

/** A second net in case a draft ends up in content/legal.ts. */
const draft = /\bplaceholder\b|lorem ipsum|replace with lawyer|\bTODO\b/i;

export function publishable(text: LegalText | null) {
  if (!text?.version.trim() || !text.sections.length) return null;
  const complete = text.sections.every(
    ({ heading = "", paragraphs }) =>
      !draft.test(heading) &&
      paragraphs.length > 0 &&
      paragraphs.every((line) => line.trim() && !draft.test(line)),
  );
  return complete ? text : null;
}

const functionNote =
  "You can also withdraw online with the function “Withdraw from contract”, which is linked at the bottom of every page of the shop. If you use it, we will send you an acknowledgement of receipt by email without delay, with the content of your declaration and the date and time of its receipt.";

/**
 * The text as it may be shown, with the tokens of content/legal.ts filled in.
 * Null for a draft, and for a text that names the seller while the seller's
 * details are incomplete.
 */
export function legalText(
  text: LegalText | null,
  env: Env,
  withdrawalFunction: boolean,
): LegalText | null {
  const ready = publishable(text);
  if (!ready) return null;
  const seller = sellerDetails(env);
  const named = seller
    ? [seller.name, ...seller.address, ...seller.contact].join(", ")
    : null;
  if (!named && JSON.stringify(ready).includes("{seller}")) return null;
  return {
    ...ready,
    sections: ready.sections.map(({ heading, paragraphs }) => ({
      ...(heading ? { heading } : {}),
      paragraphs: paragraphs.flatMap((line) => {
        if (line === "{withdrawalFunction}")
          return withdrawalFunction ? [functionNote] : [];
        // A function, so that "$" in an address stays what it is.
        return [line.replaceAll("{seller}", () => named ?? "")];
      }),
    })),
  };
}

/** What the order mail appends: both texts or none. */
export function mailTexts(env: Env, texts: Texts, withdrawalFunction = false) {
  const terms = legalText(texts.terms, env, withdrawalFunction);
  const withdrawal = legalText(texts.withdrawal, env, withdrawalFunction);
  if (env.ORDER_MAIL_LEGAL_TEXTS !== "true" || !terms || !withdrawal) return [];
  return [
    { title: "Terms and Conditions", text: terms },
    { title: "Right of Withdrawal", text: withdrawal },
  ];
}

/** For the health page: off is a choice, on without texts is a problem. */
export function mailTextsStatus(env: Env, texts: Texts) {
  if (env.ORDER_MAIL_LEGAL_TEXTS !== "true")
    return { status: "none" as const, detail: "Not appended (switched off)" };
  return mailTexts(env, texts).length
    ? { status: "ok" as const, detail: "Appended to the order confirmation" }
    : {
        status: "error" as const,
        detail: "Switched on, but terms, withdrawal information or seller details are missing",
      };
}
