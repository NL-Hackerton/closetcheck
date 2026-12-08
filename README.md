# ClosetCheck

**Before you buy that secondhand find, see it with the clothes you already own.**

ClosetCheck is a web app for secondhand and online shoppers. Paste a listing (or upload a photo of it), add a few pieces you already own, and ClosetCheck:

1. tells you instantly — before any try-on — how many **new outfits** the item adds to your closet, whether you already own a **look-alike**, and the estimated **cost per wear**, ending in **Buy / Think twice / Skip**, or **Hold** when the listing photo or item type can't be trusted;
2. renders the item **on you, layered with your own clothes**, using the [Clothsy AI try-on API](https://clothsyai.fabricvton.com/docs/api) — not just the single item on a blank outfit.

Live app: https://closetcheck.vercel.app · Built for **HackTheFashion Global'26** (track: **Styling & Wardrobe** — "wear what you already own", applied to resale buying).

![Demo screen](docs/screenshot-demo.png)

## Why

- Online apparel return rates are high (US online returns ≈ 24.5% of sales in 2024, Appriss Retail × Deloitte), and "the item looked different from the photo" is behind about a third of returns (Rithum, 2025).
- Secondhand sales are usually final, so the buyer carries the cost of a regret purchase.
- Existing try-on buttons show one product on a shopper. They don't answer the question shoppers actually have: *does this work with what I already own, and do I already have something like it?*

ClosetCheck does not judge fit or size — it says so on every verdict.

## How it uses the Clothsy AI API

| Step | Where | Clothsy call |
|---|---|---|
| Shopper photo, closet photos and the listing photo are prepared in the browser (EXIF rotation, JPEG < 4 MB) | browser | — |
| Each image is uploaded once and its 24-hour id is cached in IndexedDB | `POST /api/upload` | `POST /images` |
| Each layer of each look is started with a per-click `Idempotency-Key`, behind a visitor quota and an account credit floor | `POST /api/tryon` | `POST /tryons` |
| Progress is polled every 2.5 s | `GET /api/tryon/:id` | `GET /tryons/{id}` |
| A finished look is re-uploaded **byte-for-byte** (the embedded AI label is kept) and becomes the person photo for the next layer | `POST /api/upload` (JSON) | `POST /images` |
| Remaining credits are checked before every live try-on | server | `GET /account` |

**Render planner.** Each look becomes a layer list in wearing order (bottom → top/dress → outer), because the engine replaces a garment in the same region rather than layering over it. Layer lists are merged into a prefix tree so looks that start the same share those steps, capped at 4 try-ons per check. Items that add no new outfit are answered with **zero** try-ons.

**Chaining fallback.** The engine occasionally refuses an AI-generated look as the next person photo (`IMAGE_REJECTED`). ClosetCheck then renders that layer on the shopper's original photo (rejections are not charged) and labels the card "shown on your original photo" instead of failing the whole check.

**Verdict engine** (`src/lib/engine`, pure TypeScript with unit tests):

- garment colour is read in the browser (border-colour background removal + centre-weighted colour buckets), compared in CIE Lab;
- *look-alike* = same type and ΔE < 15;
- an outfit is *good* when colour harmony (neutral / tonal / complementary) and formality gap pass, and it doesn't put two prints together;
- *new outfits* = good looks containing the item that no owned look-alike could already make;
- cost per wear = price ÷ (new outfits × 4 wears) — an explicit assumption shown in the UI.

```
src/
  app/            pages (/, /check, /widget, /how-it-works) and API routes (/api/*)
  components/     verdict card, render timeline, before/after results
  lib/engine/     colour, verdict and render planner (pure, tested)
  lib/client/     image prep, IndexedDB store, render runner, API inspector
  lib/server/     Clothsy client, quota and credit guard (server-only)
scripts/          pre-renders the demo looks with the real API
```

## Privacy and responsible use

- The shopper photo and closet stay in the browser (IndexedDB). The server stores nothing; images go only to Clothsy for the try-on (Clothsy keeps API images up to 90 days).
- The shopper must confirm they are an adult and that the photo is theirs (or used with the adult's permission). `consent: true` is only sent after that box is ticked.
- Every try-on image is captioned "AI-generated preview" and keeps Clothsy's embedded AI label (results are never re-encoded).
- All people in the demo are AI-generated fictional adults. Garment and listing photos in the demo are AI-generated; no brand logos.

## Run locally

```bash
pnpm install
cp .env.example .env.local   # add your Clothsy key and a random QUOTA_SECRET
pnpm dev
pnpm test                    # engine unit tests
```

Environment variables: `CLOTHSY_API_KEY` (server only), `QUOTA_SECRET` (signs the visitor quota cookie), `VISITOR_DAILY_LIMIT` (default 6), `CREDIT_RESERVE` (default 10).

To regenerate the demo looks: `CLOTHSY_API_KEY=… pnpm tsx scripts/prerender-demo.mts`.

## Built during the hackathon

This is a new project started on 6 December 2026 for HackTheFashion Global'26 (registration opened 1 December). During the Submission Period (from 8 December) it gained the credit-free outfit board, the Ask-a-friend share, multi-photo closet adding, Recent checks and print-aware outfit rules. The commit history shows the work.

## Credits and licence

MIT licence (see `LICENSE`). Uses Next.js, React, Tailwind CSS, `clothsy-ai` (MIT), `idb-keyval` (Apache-2.0), `react-compare-slider` (MIT), `lucide-react` (ISC), `ipaddr.js` (MIT). Demo images were generated with Figma's image generation.
