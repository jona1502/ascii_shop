import { adminRoute } from "@/lib/admin-action";
import { forgetPromoState } from "@/lib/promo-banner";
import { saveSettings } from "@/lib/settings";
import { validateSettingsInput, type Settings } from "@/lib/settings-rules";

const fail = (error: string) => Response.json({ error }, { status: 400 });
const banner = ({ promoBanner, promoText, promoCode }: Settings) => ({
  promoBanner,
  promoText,
  promoCode,
});

/** Saves the promo banner: on or off, its text and its code. */
export const PATCH = adminRoute(async ({ body, admin, audit }) => {
  const input = validateSettingsInput({
    promoBanner: body.promoBanner,
    promoText: body.promoText,
    promoCode: body.promoCode,
  });
  if (!input.ok) return fail(input.error);
  const { promoBanner, promoText, promoCode } = input.value;
  if (promoBanner && (!promoText || !promoCode))
    return fail("A banner that is on needs a text and a code.");
  await saveSettings(input.value, admin.id, async (before, after, tx) => {
    await audit(
      {
        action: "discount.banner",
        targetType: "discount",
        before: banner(before),
        after: banner(after),
      },
      tx,
    );
  });
  forgetPromoState();
  return { saved: true };
});
