import { lookup } from "node:dns";
import type { LookupAddress } from "node:dns";
import ipaddr from "ipaddr.js";
import { Agent, type Response as UndiciResponse, fetch as undiciFetch } from "undici";

const MAX_HTML = 1_500_000;
const MAX_IMAGE = 8 * 1024 * 1024;

function isPublic(address: string): boolean {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}

/**
 * SSRF guard at connect time: the address checked is the address dialled, so a
 * DNS answer that changes between check and connect (rebinding) can't slip through.
 */
const publicOnly = new Agent({
  connect: {
    lookup(hostname, options, callback) {
      lookup(hostname, { ...options, all: true }, (err, addresses) => {
        if (err) return callback(err, "", 0);
        const list = (addresses as LookupAddress[]).filter((a) => isPublic(a.address));
        if (list.length === 0) return callback(new Error("That link points to a private address."), "", 0);
        // Dial only the first public address, so the checked address is the one connected to.
        // Node asks for an array when `all` is set (happy-eyeballs), otherwise a single address.
        const wantsAll = typeof options === "object" && options !== null && "all" in options && options.all === true;
        if (wantsAll) {
          const arrayCallback: (err: null, addrs: LookupAddress[]) => void = callback;
          return arrayCallback(null, [list[0]]);
        }
        callback(null, list[0].address, list[0].family);
      });
    },
  },
});

/** Fetch with manual redirects so every hop is re-validated. Returns the response and its final URL. */
async function guardedFetch(raw: string, accept: string) {
  let current = new URL(raw);
  for (let hop = 0; hop < 4; hop++) {
    if (current.protocol !== "https:" || (current.port && current.port !== "443")) throw new Error("Only https links are supported.");
    const res = await undiciFetch(current, {
      dispatcher: publicOnly,
      redirect: "manual",
      headers: { accept, "user-agent": "ClosetCheck/1.0 (+listing preview)" },
      signal: AbortSignal.timeout(8000),
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      current = new URL(next, current);
      continue;
    }
    return { res, url: current };
  }
  throw new Error("Too many redirects.");
}

/** Read at most `limit` bytes, cancelling the download beyond that. */
async function readCapped(res: UndiciResponse, limit: number): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > limit) throw new Error("That file is too large.");
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error("That file is too large.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/** Identify JPEG / PNG / WebP by magic bytes; anything else (SVG, HTML…) is refused. */
function sniffImage(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

function meta(html: string, prop: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`,
    "i",
  );
  const m = html.match(re);
  const v = m?.[1] ?? m?.[2];
  return v ? v.replace(/&amp;/g, "&").trim() : null;
}

/**
 * GET /api/listing?url=…    → { title, price, imageUrl } from the listing's Open Graph tags
 * GET /api/listing?image=…  → the listing photo (JPEG/PNG/WebP only) so the browser can analyse and upload it
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const image = params.get("image");
    if (image) {
      const { res } = await guardedFetch(image, "image/jpeg,image/png,image/webp");
      if (!res.ok) throw new Error("That listing image couldn't be loaded.");
      const bytes = await readCapped(res, MAX_IMAGE);
      const type = sniffImage(bytes);
      if (!type) throw new Error("That listing image isn't a JPEG, PNG or WebP photo.");
      return new Response(Buffer.from(bytes), {
        headers: {
          "content-type": type,
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox",
          "content-disposition": 'inline; filename="listing"',
          "cache-control": "private, max-age=600",
        },
      });
    }

    const link = params.get("url");
    if (!link) return Response.json({ error: "Paste a listing link.", code: "INVALID_REQUEST" }, { status: 400 });
    const { res, url } = await guardedFetch(link, "text/html");
    if (!res.ok) throw new Error("That site didn't let us read the listing.");
    const html = new TextDecoder().decode(await readCapped(res, MAX_HTML));
    const imageUrl = meta(html, "og:image") ?? meta(html, "twitter:image");
    if (!imageUrl) throw new Error("No product photo found on that page.");
    const price = meta(html, "product:price:amount") ?? meta(html, "og:price:amount");
    return Response.json({
      title: meta(html, "og:title") ?? meta(html, "twitter:title") ?? "Listing item",
      price: price ? Number.parseFloat(price) : null,
      imageUrl: new URL(imageUrl, url).toString(),
    });
  } catch (err) {
    // undici wraps connect-time refusals (e.g. the private-address guard) as "fetch failed".
    const message = !(err instanceof Error) || err.message === "fetch failed" ? "We couldn't reach that link." : err.message;
    return Response.json({ error: `${message} Upload a screenshot or photo instead.`, code: "LISTING_UNREADABLE" }, { status: 422 });
  }
}
