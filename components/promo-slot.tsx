import { PromoBanner } from "@/components/promo-banner";
import { promoBannerText } from "@/lib/promo-banner";
import type { Settings } from "@/lib/settings-rules";

/** Streams the promo banner in, so that the page never waits for Stripe. */
export async function PromoSlot({ settings }: { settings: Settings }) {
  const text = await promoBannerText(settings);
  return text ? <PromoBanner text={text} /> : null;
}
