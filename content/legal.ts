// The one source of the legal texts: the pages show them and the order mail
// can append them. Only wording that a lawyer has approved goes in here. While
// an entry is null, its page shows a placeholder, which lives in the page and
// therefore cannot reach a mail.

export type LegalText = {
  /** Shown with the text, e.g. the date it applies from. */
  version: string;
  sections: { heading?: string; paragraphs: string[] }[];
};

export const legalTexts: {
  terms: LegalText | null;
  withdrawal: LegalText | null;
} = {
  terms: null,
  withdrawal: null,
};
