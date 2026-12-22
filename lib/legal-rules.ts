// Which legal text may be published or mailed. No runtime imports, so the
// tests load this file directly.
import type { LegalText } from "../content/legal.ts";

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

/** What the order mail appends: both texts or none. */
export function mailTexts(env: Env, texts: Texts) {
  const terms = publishable(texts.terms);
  const withdrawal = publishable(texts.withdrawal);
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
        detail: "Switched on, but terms or withdrawal information are missing",
      };
}
