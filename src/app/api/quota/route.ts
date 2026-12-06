import { quotaStatus } from "@/lib/server/quota";

export const runtime = "nodejs";

export async function GET() {
  const status = await quotaStatus();
  return Response.json(status, { headers: { "cache-control": "no-store" } });
}
