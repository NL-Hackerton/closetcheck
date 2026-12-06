import Link from "next/link";
import { Heart, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";

export const metadata = { title: "For resale sites · ClosetCheck" };

export default function WidgetPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-serif text-3xl">One button on a resale listing</h1>
      <p className="mt-2 max-w-3xl text-muted">
        Secondhand sales are usually final, so a buyer who regrets a purchase is stuck with it. A “Check against my closet”
        button lets buyers see the item with clothes they already own before they pay. Below is a mock listing page on a
        fictional marketplace with the button embedded.
      </p>

      <div className="mt-6 overflow-hidden rounded-card border border-line bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-line bg-[#f4f1ec] px-4 py-2 text-sm">
          <span className="font-semibold">rewear.example</span>
          <span className="text-muted">/ women / tops</span>
        </div>
        <div className="grid gap-6 p-5 md:grid-cols-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/demo/garments/resale-striped-top.jpg" alt="Listing photo: navy striped long-sleeve top on a wooden floor" className="aspect-[3/4] w-full rounded-xl object-cover" />
          <div>
            <p className="text-sm text-muted">@closetclearout · Like new · Size M</p>
            <h2 className="mt-1 font-serif text-2xl">Navy striped long-sleeve top</h2>
            <p className="mt-2 text-2xl font-semibold">$12.00</p>
            <div className="mt-5 space-y-3">
              <button type="button" className="w-full rounded-full bg-ink px-5 py-3 font-semibold text-white">Buy now</button>
              <Link
                href="/check?listing=resale-striped-top"
                className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-accent px-5 py-3 font-semibold text-accent"
              >
                <Sparkles size={18} aria-hidden /> Check against my closet
              </Link>
              <div className="flex gap-4 text-sm text-muted">
                <span className="inline-flex items-center gap-1"><Heart size={16} aria-hidden /> 14</span>
                <span className="inline-flex items-center gap-1"><MessageCircle size={16} aria-hidden /> Ask seller</span>
              </div>
            </div>
            <p className="mt-6 flex items-start gap-2 rounded-xl bg-paper p-3 text-xs text-muted">
              <ShieldCheck size={16} aria-hidden className="mt-0.5 shrink-0" />
              The buyer&apos;s photo and closet stay in their browser. The marketplace only adds a link with the listing image;
              try-ons run through ClosetCheck&apos;s server with the Clothsy AI API key, never in the page.
            </p>
          </div>
        </div>
      </div>

      <section className="mt-8 grid gap-4 md:grid-cols-3">
        {[
          ["Integration", "A link or iframe with the listing image URL and price. No SDK in the marketplace page, no API key in the browser."],
          ["Cost per check", "At most 4 try-ons per check (shared steps cut it to 2–3). Items that add no new outfit are answered without any try-on."],
          ["What the marketplace gets", "Fewer regret purchases and disputes on final-sale items, and a reason for buyers to save their closet on the platform."],
        ].map(([t, d]) => (
          <div key={t} className="rounded-card border border-line bg-card p-4">
            <h3 className="font-semibold">{t}</h3>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
