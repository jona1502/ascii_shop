import { adminRoute } from "@/lib/admin-action";
import { validateCodeInput } from "@/lib/discount-code-rules";
import { createDiscountCode } from "@/lib/discount-codes";
import { respondDiscount } from "@/lib/discount-route";
import { forgetPromoState } from "@/lib/promo-banner";

/** Creates a discount code in Stripe. */
export const POST = adminRoute(async ({ body, audit }) => {
  const input = validateCodeInput(body);
  if (!input.ok)
    return Response.json(
      { error: input.error, fields: input.fields },
      { status: 400 },
    );
  return respondDiscount(async () => {
    const created = await createDiscountCode(input.value);
    forgetPromoState();
    const { code, percent, expiresAt, maxRedemptions, firstOrderOnly } =
      input.value;
    await audit({
      action: "discount.create",
      targetType: "discount",
      targetId: created.id,
      after: {
        code,
        percent,
        expiresAt: expiresAt && new Date(expiresAt * 1000).toISOString(),
        maxRedemptions,
        firstOrderOnly,
      },
    });
    return created;
  });
});
