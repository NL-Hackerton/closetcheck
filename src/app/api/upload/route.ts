import { clothsy, isClothsyResultUrl, toFailure } from "@/lib/server/clothsy";

const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Upload an image to Clothsy and return its 24-hour image id.
 * Accepts either a multipart `file` (shopper photo, garment photo) or JSON
 * `{ resultUrl }` to chain a previous try-on: the result's original bytes are
 * re-uploaded unchanged so the embedded AI label is preserved.
 */
export async function POST(request: Request) {
  try {
    let bytes: Uint8Array;
    let contentType: "image/jpeg" | "image/png";

    if (request.headers.get("content-type")?.startsWith("application/json")) {
      const { resultUrl } = (await request.json()) as { resultUrl?: string };
      if (!resultUrl || !isClothsyResultUrl(resultUrl)) {
        return Response.json({ error: "Only Clothsy result URLs can be chained.", code: "INVALID_REQUEST" }, { status: 400 });
      }
      const res = await fetch(resultUrl, { redirect: "error", signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        return Response.json({ error: "That look has expired. Render it again.", code: "RESULT_EXPIRED" }, { status: 410 });
      }
      bytes = new Uint8Array(await res.arrayBuffer());
      contentType = res.headers.get("content-type")?.includes("png") ? "image/png" : "image/jpeg";
    } else {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return Response.json({ error: "No image received.", code: "INVALID_REQUEST" }, { status: 400 });
      }
      if (file.type !== "image/jpeg" && file.type !== "image/png") {
        return Response.json({ error: "Please use a JPEG or PNG image.", code: "UNSUPPORTED_IMAGE" }, { status: 400 });
      }
      bytes = new Uint8Array(await file.arrayBuffer());
      contentType = file.type;
    }

    if (bytes.byteLength > MAX_BYTES) {
      return Response.json({ error: "That image is larger than 4 MB.", code: "IMAGE_TOO_LARGE" }, { status: 413 });
    }
    const uploaded = await clothsy().images.upload(bytes, { contentType });
    return Response.json(uploaded);
  } catch (err) {
    const f = toFailure(err);
    return Response.json({ error: f.error, code: f.code }, { status: f.status });
  }
}
