import { Inspector } from "./inspector";

export const metadata = { title: "How it works · ClosetCheck" };

const FLOW = [
  ["Browser", "Prepares photos (EXIF rotation, resize to JPEG < 4 MB), reads garment colour, checks photo quality. Photo and closet stay in IndexedDB."],
  ["Verdict engine", "Pure TypeScript rules: Lab colour distance for look-alikes, colour-harmony and formality rules for outfits, “new outfits” = good looks no owned look-alike can already make. Hold when the listing photo or item type can't be trusted."],
  ["Render planner", "Each look becomes a layer list (bottom → top/dress → outer). Lists merge into a prefix tree, so shared starts render once; at most 4 try-ons per check."],
  ["Next.js API routes", "POST /api/upload → Clothsy POST /images (24 h ids). POST /api/tryon → POST /tryons with a per-click Idempotency-Key, after a signed-cookie visitor quota and an account credit floor. GET /api/tryon/:id → GET /tryons/:id polling."],
  ["Chaining", "A finished look is re-uploaded byte-for-byte (the AI label inside the image is kept) and becomes the person photo for the next layer. If Clothsy refuses the chained photo, that layer is rendered on the original photo and the card says so."],
];

export default function HowItWorks() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-serif text-3xl">How ClosetCheck uses the Clothsy AI try-on API</h1>
      <figure className="mt-6 overflow-x-auto rounded-card border border-line bg-card p-4">
        <svg viewBox="0 0 980 230" className="min-w-[760px]" role="img" aria-label="Architecture: browser, verdict engine and render planner on the client; Next.js API routes call Clothsy images and tryons endpoints; results are chained back.">
          <defs>
            <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0L10 5L0 10z" fill="#1c2233" />
            </marker>
          </defs>
          {[
            [10, "Browser", "photo prep · IndexedDB"],
            [205, "Verdict engine", "look-alikes · outfits"],
            [400, "Render planner", "prefix tree ≤ 4 try-ons"],
            [595, "Next.js routes", "quota · idempotency"],
            [790, "Clothsy API", "/images · /tryons"],
          ].map(([x, t, s]) => (
            <g key={t as string} transform={`translate(${x},70)`}>
              <rect width="175" height="70" rx="14" fill="#fbf8f3" stroke="#1c2233" />
              <text x="87" y="30" textAnchor="middle" fontSize="15" fontWeight="600" fill="#1c2233">{t}</text>
              <text x="87" y="50" textAnchor="middle" fontSize="12" fill="#5d6475">{s}</text>
            </g>
          ))}
          {[185, 380, 575, 770].map((x) => (
            <line key={x} x1={x} y1="105" x2={x + 18} y2="105" stroke="#1c2233" markerEnd="url(#a)" />
          ))}
          <path d="M877 140 C 877 210, 682 210, 682 145" fill="none" stroke="#2f4fd8" strokeDasharray="5 4" markerEnd="url(#a)" />
          <text x="780" y="205" textAnchor="middle" fontSize="12" fill="#2f4fd8">result bytes re-uploaded as next person photo</text>
          <text x="490" y="40" textAnchor="middle" fontSize="12" fill="#5d6475">API key lives only in the server routes</text>
        </svg>
      </figure>
      <ol className="mt-6 space-y-3">
        {FLOW.map(([t, d], i) => (
          <li key={t} className="rounded-card border border-line bg-card p-4">
            <h2 className="font-semibold">{i + 1}. {t}</h2>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </li>
        ))}
      </ol>
      <Inspector />
    </div>
  );
}
