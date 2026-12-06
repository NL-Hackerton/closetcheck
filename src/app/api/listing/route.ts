import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";

const MAX_HTML = 1_500_000;
const MAX_IMAGE = 8 * 1024 * 1024;

/** Refuse anything that resolves to a private, loopback or link-local address (SSRF guard). */
async function assertPublicHttps(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" || (url.port && url.port !== "443")) throw new Error("Only https links are supported.");
  const addrs = await lookup(url.hostname, { all: true });
  for (const { address } of addrs) {
    const parsed = ipaddr.process(address);
    if (parsed.range() !== "unicast") throw new Error("That link points to a private address.");
  }
  return url;
}

/** Fetch with manual redirects so every hop goes through the SSRF guard. */
async function guardedFetch(raw: string, accept: string): Promise<Response> {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicHttps(current);
    const res = await fetch(url, {
      redirect: "manual",
      headers: { accept, "user-agent": "ClosetCheck/1.0 (+listing preview)" },
      signal: AbortSignal.timeout(8000),
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      current = new URL(next, url).toString();
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects.");
}

function meta(html: string, prop: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, "i");
  const m = html.match(re);
  const v = m?.[1] ?? m?.[2];
  return v ? v.replace(/&amp;/g, "&").trim() : null;
}

/**
 * GET /api/listing?url=…           → { title, price, imageUrl } from the listing's Open Graph tags
 * GET /api/listing?image=…         → the listing image bytes (so the browser can analyse and upload it)
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const image = params.get("image");
    if (image) {
      const res = await guardedFetch(image, "image/jpeg,image/png,image/webp,image/*");
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/")) throw new Error("That listing image couldn't be loaded.");
      const bytes = await res.arrayBuffer();
      if (bytes.byteLength > MAX_IMAGE) throw new Error("That listing image is too large.");
      return new Response(bytes, { headers: { "content-type": type, "cache-control": "private, max-age=600" } });
    }

    const link = params.get("url");
    if (!link) return Response.json({ error: "Paste a listing link.", code: "INVALID_REQUEST" }, { status: 400 });
    const res = await guardedFetch(link, "text/html");
    if (!res.ok) throw new Error("That site didn't let us read the listing.");
    const html = (await res.text()).slice(0, MAX_HTML);
    const imageUrl = meta(html, "og:image") ?? meta(html, "twitter:image");
    if (!imageUrl) throw new Error("No product photo found on that page.");
    const price = meta(html, "product:price:amount") ?? meta(html, "og:price:amount");
    return Response.json({
      title: meta(html, "og:title") ?? meta(html, "twitter:title") ?? "Listing item",
      price: price ? Number.parseFloat(price) : null,
      imageUrl: new URL(imageUrl, link).toString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "We couldn't read that listing.";
    return Response.json(
      { error: `${message} Upload a screenshot or photo instead.`, code: "LISTING_UNREADABLE" },
      { status: 422 },
    );
  }
}
