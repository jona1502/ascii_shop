import { isAdmin } from "@/lib/admin";
import { clientIp, parseJsonObject } from "@/lib/admin-request";
import { getSession } from "@/lib/auth";
import { campaignName } from "@/lib/campaign-rules";
import { hasShopOrigin } from "@/lib/origin";
import { recordPageView } from "@/lib/page-view";
import {
  isBotUserAgent,
  isOptedOut,
  MAX_BODY_BYTES,
  normalisePath,
  readLimitedText,
} from "@/lib/page-view-rules";

/** The same answer for recorded and skipped views. */
const done = () => new Response(null, { status: 204 });

const fail = (error: string, status: number) =>
  Response.json({ error }, { status });

export async function POST(request: Request) {
  if (!hasShopOrigin(request)) return fail("Invalid origin.", 403);
  const text = await readLimitedText(request, MAX_BODY_BYTES);
  if (text === null) return fail("Request too large.", 413);
  const body = parseJsonObject(text);
  if (!body) return fail("Invalid request.", 400);

  const view = normalisePath(body.path);
  const userAgent = request.headers.get("user-agent") ?? "";
  if (!view || isOptedOut(request.headers) || isBotUserAgent(userAgent))
    return done();

  try {
    const session = await getSession();
    if (!isAdmin(session?.user)) {
      await recordPageView({
        view,
        channel: campaignName(body.channel),
        ip: clientIp(request.headers),
        userAgent,
      });
    }
  } catch (error) {
    // Only the error type: messages of database errors can quote the data.
    console.error("[page-view] not recorded", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
  }
  return done();
}
