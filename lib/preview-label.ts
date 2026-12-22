// No imports on purpose, so the tests can load this file directly.

/**
 * Alternative text of a preview. Without a name the preview stands next to
 * text that already says which scene it is, and stays silent.
 */
export function previewLabel(name: string | undefined, format: string) {
  return name ? `${name}, ${format.toLowerCase()} preview` : "";
}
