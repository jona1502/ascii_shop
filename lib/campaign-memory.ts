/**
 * The campaign name of the address the visit started with. It only lives in
 * the memory of the open page: nothing is stored in the browser, and a reload
 * forgets it. Browser only.
 */
import { campaignFromSearch, type Campaign } from "./campaign-rules";

let current: Campaign | null = null;

export function rememberCampaign(search: string) {
  current = campaignFromSearch(search);
  return current;
}

export const rememberedCampaign = () => current;
