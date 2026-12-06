import { clothsy, toFailure } from "@/lib/server/clothsy";
import { checkTicket } from "@/lib/server/quota";

type Body = {
  personImageId?: string;
  garmentImageId?: string;
  title?: string;
  consent?: boolean;
  /** Client-generated key, reused when the client retries the same click. */
  requestKey?: string;
  /** Signed reservation from POST /api/quota. */
  ticket?: string;
};

const KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Body;
  if (body.consent !== true) {
    return Response.json({ error: "Please confirm consent before trying on.", code: "CONSENT_REQUIRED" }, { status: 403 });
  }
  if (!body.personImageId?.startsWith("img_") || !body.garmentImageId?.startsWith("img_")) {
    return Response.json({ error: "Add a photo and a garment first.", code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (!body.requestKey || !KEY_RE.test(body.requestKey)) {
    return Response.json({ error: "Invalid request key.", code: "INVALID_REQUEST" }, { status: 400 });
  }

  try {
    const blocked = await checkTicket(body.ticket);
    if (blocked) {
      const error =
        blocked === "NO_TICKET"
          ? "This check expired. Press the button again."
          : "Live try-ons are paused to keep credits for judging. The pre-rendered demo looks are still here.";
      return Response.json({ error, code: blocked }, { status: 429 });
    }
    const created = await clothsy().tryons.create({
      person: { imageId: body.personImageId },
      garment: { imageId: body.garmentImageId },
      title: body.title?.slice(0, 120),
      consent: true,
      idempotencyKey: body.requestKey,
    });
    return Response.json({ id: created.id, status: created.status }, { status: 202 });
  } catch (err) {
    const f = toFailure(err);
    return Response.json({ error: f.error, code: f.code }, { status: f.status });
  }
}
