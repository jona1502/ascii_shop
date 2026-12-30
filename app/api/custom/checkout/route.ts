import { getSession } from "@/lib/auth";
import { isShopOrigin } from "@/lib/cart";
import { startCustomCheckout } from "@/lib/custom-checkout";
import { loadSettings } from "@/lib/settings";

export async function POST(request: Request) {
  const originOk = isShopOrigin(request);
  const { status, body } = await startCustomCheckout({
    originOk,
    settings: await loadSettings(),
    env: process.env,
    account: originOk ? await getSession() : null,
    body: await request.json().catch(() => null),
    shopOrigin: new URL(process.env.BETTER_AUTH_URL ?? request.url).origin,
  });
  return Response.json(body, { status });
}
