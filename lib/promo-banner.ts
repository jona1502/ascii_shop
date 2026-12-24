import { bannerBlocker, shopBanner } from "@/lib/discount-code-rules";
import { discountCodeState } from "@/lib/discount-codes";
import { createPromoCache } from "@/lib/promo-cache";
import type { Settings } from "@/lib/settings-rules";

// On globalThis: pages and route handlers may be bundled separately, and an
// admin change has to clear the cache the pages read.
const shared = globalThis as { promoCache?: ReturnType<typeof createPromoCache> };
const cache = () =>
  (shared.promoCache ??= createPromoCache({ load: discountCodeState }));

/** Text of the promo banner for this request, or null. */
export async function promoBannerText(settings: Settings) {
  if (bannerBlocker(settings)) return null;
  return shopBanner(settings, await cache().usable(settings.promoCode));
}

export const forgetPromoState = () => cache().invalidate();
