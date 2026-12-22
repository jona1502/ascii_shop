// How the shop reads the description the admin typed. No imports, so the
// tests load this file directly.

/** Paragraphs are separated by blank lines; single line breaks stay inside. */
export function descriptionParagraphs(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

/** Length search engines show of a meta description, roughly. */
export const metaDescriptionLength = 160;
/** Enough for the first paragraph in structured data. */
export const dataDescriptionLength = 500;

/**
 * One line of plain text of at most `max` characters. A longer text ends after
 * its last whole sentence that fits, unless that drops more than half of the
 * room; then it ends at a word with an ellipsis.
 */
export function summaryText(text: string, max: number) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  // One character more than fits, to see whether the cut falls on a space.
  const head = flat.slice(0, max + 1);
  const sentences = /^.*[.!?](?= )/.exec(head)?.[0];
  if (sentences && sentences.length >= max / 2) return sentences;
  const room = flat.slice(0, max);
  const space = room.lastIndexOf(" ");
  const cut = (space > 0 ? room.slice(0, space) : flat.slice(0, max - 1))
    // Half of a surrogate pair is no character.
    .replace(/[\uD800-\uDBFF]$/, "")
    .replace(/[\s,;:.–-]+$/, "");
  return `${cut}…`;
}
