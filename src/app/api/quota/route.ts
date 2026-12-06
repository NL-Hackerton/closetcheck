import { MAX_RESERVATION, quotaStatus, reserve } from "@/lib/server/quota";

export async function GET() {
  const status = await quotaStatus();
  return Response.json(status, { headers: { "cache-control": "no-store" } });
}

/** Reserve live try-ons for one check: `{ count }` → `{ ticket, count }`. */
export async function POST(request: Request) {
  const { count } = (await request.json().catch(() => ({}))) as { count?: number };
  if (!Number.isInteger(count) || count! < 1 || count! > MAX_RESERVATION) {
    return Response.json({ error: "Invalid request.", code: "INVALID_REQUEST" }, { status: 400 });
  }
  const r = await reserve(count!);
  if (r === "VISITOR_LIMIT") {
    return Response.json({ error: "You've used today's live try-ons on this device. The demo looks on the home page are pre-rendered.", code: r }, { status: 429 });
  }
  if (r === "CREDIT_RESERVE") {
    return Response.json({ error: "Live try-ons are paused to keep credits for judging. The demo looks on the home page are pre-rendered.", code: r }, { status: 429 });
  }
  return Response.json(r);
}
