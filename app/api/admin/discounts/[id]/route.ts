import { adminRoute } from "@/lib/admin-action";
import { codeIdPattern } from "@/lib/discount-code-rules";
import { setDiscountCodeActive } from "@/lib/discount-codes";
import { respondDiscount } from "@/lib/discount-route";
import { forgetPromoState } from "@/lib/promo-banner";

/** Switches a discount code on or off. */
export const PATCH = adminRoute(async ({ params, body, audit }) => {
  const id = String(params.id);
  if (!codeIdPattern.test(id))
    return Response.json({ error: "Unknown code." }, { status: 404 });
  const { active } = body;
  if (typeof active !== "boolean")
    return Response.json(
      { error: "active must be true or false." },
      { status: 400 },
    );
  return respondDiscount(async () => {
    const { code } = await setDiscountCodeActive(id, active);
    forgetPromoState();
    await audit({
      action: active ? "discount.activate" : "discount.deactivate",
      targetType: "discount",
      targetId: id,
      before: { code, active: !active },
      after: { code, active },
    });
    return { id, active };
  });
});
