import { clothsy, toFailure } from "@/lib/server/clothsy";

export const runtime = "nodejs";

const ID_RE = /^[0-9a-f-]{36}$/;

export async function GET(_request: Request, ctx: RouteContext<"/api/tryon/[id]">) {
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) {
    return Response.json({ error: "Unknown try-on.", code: "INVALID_REQUEST" }, { status: 400 });
  }
  try {
    const t = await clothsy().tryons.retrieve(id);
    return Response.json(
      { id: t.id, status: t.status, resultUrl: t.resultUrl, message: t.message ?? null },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    const f = toFailure(err);
    return Response.json({ error: f.error, code: f.code }, { status: f.status });
  }
}
