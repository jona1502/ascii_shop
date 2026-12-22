import { prisma } from "@/lib/db";
import { healthReply, runCheck } from "@/lib/health-rules";

export const dynamic = "force-dynamic";

/** For the Docker healthcheck and an external uptime monitor. */
export async function GET() {
  const database = await runCheck(async () => {
    await prisma.$queryRaw`SELECT 1`;
    return "ok";
  }, 2000);
  const reply = healthReply(database);
  return Response.json(reply.body, {
    status: reply.status,
    headers: { "Cache-Control": "no-store" },
  });
}
