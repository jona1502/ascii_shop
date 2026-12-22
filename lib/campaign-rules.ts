/** Campaign names of links to the shop, e.g. "/?from=tiktok". No imports: the browser uses it too. */

/** The only names that are ever stored. Everything else is dropped. */
export const campaigns = [
  "tiktok",
  "instagram",
  "youtube",
  "pinterest",
  "newsletter",
] as const;

export type Campaign = (typeof campaigns)[number];

export const campaignLabels: Record<Campaign, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  youtube: "YouTube",
  pinterest: "Pinterest",
  newsletter: "Newsletter",
};

export function campaignName(input: unknown): Campaign | null {
  return campaigns.find((name) => name === input) ?? null;
}

/** Reads `from` of a query string. All other parameters stay unread. */
export function campaignFromSearch(search: string) {
  return campaignName(new URLSearchParams(search).get("from"));
}
