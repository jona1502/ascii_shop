import type { Prisma } from "@prisma/client";
import { clientIp, parseJsonObject } from "@/lib/admin-request";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { hasShopOrigin, isSameOrigin } from "@/lib/origin";
import { safeReturnPath } from "@/lib/return-path";
import { adminAccess, isFreshCode } from "@/lib/two-factor-rules";

export type AuditEntry = {
  action: string;
  targetType?: string;
  targetId?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

/** Anything that can create AuditLog rows: the shared client or a transaction. */
export type AuditClient = Pick<Prisma.TransactionClient, "auditLog">;

export type AdminContext = {
  request: Request;
  /** Dynamic route segments; `{}` for routes without any. */
  params: Record<string, string | string[] | undefined>;
  admin: { id: string; email: string };
  /** Parsed JSON body; `{}` for an empty body and for GET/HEAD. */
  body: Record<string, unknown>;
  /**
   * Appends an AuditLog row attributed to the signed-in admin. Pass a
   * transaction client to write it in the same transaction as a mutation.
   */
  audit: (entry: AuditEntry, db?: AuditClient) => Promise<void>;
};

type Handler = (context: AdminContext) => Promise<Response | object>;

const SAFE_METHODS = new Set(["GET", "HEAD"]);

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/**
 * A stale code. A download is a plain link, so a browser navigation goes to the
 * code page and back to the page it came from; scripts get a 403 to act on.
 */
function askForCode(request: Request) {
  const navigation =
    request.method === "GET" &&
    (request.headers.get("sec-fetch-mode") === "navigate" ||
      request.headers.get("accept")?.includes("text/html"));
  if (!navigation) {
    return Response.json(
      {
        error: "Confirm your authenticator code first.",
        code: "TWO_FACTOR_STALE",
      },
      { status: 403 },
    );
  }
  const referer = URL.parse(request.headers.get("referer") ?? "");
  const back =
    referer &&
    isSameOrigin(referer.origin, process.env.BETTER_AUTH_URL, request.url)
      ? safeReturnPath(referer.pathname + referer.search, "/admin")
      : "/admin";
  return new Response(null, {
    status: 303,
    headers: { location: `/two-factor?next=${encodeURIComponent(back)}` },
  });
}

/**
 * Wraps a route handler under app/api/admin/**. In order it checks the
 * Origin (except for GET/HEAD), the admin session (401 without a session,
 * 403 for non-admins and for sessions that have not passed the second factor,
 * never a redirect), and the JSON body (400), then runs the handler. Errors become a generic 500 JSON without details.
 * A handler may return a Response or a plain object (sent as JSON).
 * `freshCode` is for sensitive actions: the authenticator code must be at most
 * 15 minutes old, else it is asked for again.
 */
export function adminRoute(
  handler: Handler,
  { freshCode = false }: { freshCode?: boolean } = {},
) {
  return async (
    request: Request,
    routeContext: { params: Promise<AdminContext["params"]> },
  ): Promise<Response> => {
    try {
      const safe = SAFE_METHODS.has(request.method);
      if (!safe && !hasShopOrigin(request)) return fail("Invalid origin.", 403);

      const session = await getSession();
      if (!session) return fail("Sign in required.", 401);
      const access = adminAccess(session);
      if (access === "forbidden") return fail("Forbidden.", 403);
      if (access !== "ok") {
        return Response.json(
          { error: "Two-factor sign-in required.", code: "TWO_FACTOR_REQUIRED" },
          { status: 403 },
        );
      }

      if (freshCode && !isFreshCode(session.session.twoFactorVerifiedAt)) {
        return askForCode(request);
      }

      const body = safe ? {} : parseJsonObject(await request.text());
      if (!body) return fail("Invalid JSON body.", 400);

      const admin = { id: session.user.id, email: session.user.email };
      const ip = clientIp(request.headers);
      const result = await handler({
        request,
        params: (await routeContext?.params) ?? {},
        admin,
        body,
        audit: async (entry, db = prisma) => {
          await db.auditLog.create({
            data: {
              actorId: admin.id,
              actorEmail: admin.email,
              action: entry.action,
              targetType: entry.targetType,
              targetId: entry.targetId,
              before: entry.before,
              after: entry.after,
              ip,
            },
          });
        },
      });
      return result instanceof Response ? result : Response.json(result);
    } catch (error) {
      console.error("[admin] request failed", {
        method: request.method,
        path: new URL(request.url).pathname,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      return fail("Something went wrong.", 500);
    }
  };
}
