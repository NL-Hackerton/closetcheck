"use client";

import { AlertTriangle, Check, Clock, Copy, Layers, Loader2, Share2, Shirt, X } from "lucide-react";
import { ReactCompareSlider, ReactCompareSliderImage } from "react-compare-slider";
import { colorName, toHex } from "@/lib/engine/color";
import type { Garment, Outfit, RenderPlan, Verdict, VerdictKind } from "@/lib/engine/types";
import type { StepStatus } from "@/lib/client/render";

const BADGE: Record<VerdictKind, { label: string; className: string; Icon: typeof Check }> = {
  buy: { label: "Buy", className: "bg-buy text-white", Icon: Check },
  think_twice: { label: "Think twice", className: "bg-think text-white", Icon: Clock },
  skip: { label: "Skip", className: "bg-skip text-white", Icon: X },
  hold: { label: "Hold", className: "bg-hold text-white", Icon: AlertTriangle },
};

export function GarmentTile({ garment, image, tag }: { garment: Garment; image: string; tag?: string }) {
  return (
    <figure className="overflow-hidden rounded-card border border-line bg-card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt={garment.name} className="aspect-square w-full object-contain bg-white p-2" />
      <figcaption className="flex items-center gap-1.5 px-2 py-1.5 text-xs">
        <span
          aria-hidden
          className="h-3 w-3 shrink-0 rounded-full border border-black/10"
          style={{ background: toHex(garment.color) }}
        />
        <span className="truncate">{garment.name}</span>
        {tag && <span className="ml-auto shrink-0 rounded bg-paper px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">{tag}</span>}
      </figcaption>
    </figure>
  );
}

export function VerdictCard({ verdict, price }: { verdict: Verdict; price: number | null }) {
  const b = BADGE[verdict.kind];
  return (
    <section aria-label="Verdict" className="rounded-card border border-line bg-card p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${b.className}`}>
          <b.Icon size={16} aria-hidden /> {b.label}
        </span>
        {price !== null && <span className="text-sm text-muted">${price.toFixed(2)}</span>}
      </div>
      <h2 className="mt-3 font-serif text-2xl leading-tight">{verdict.headline}</h2>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-paper p-3">
          <dt className="text-[11px] uppercase tracking-wide text-muted">New outfits</dt>
          <dd className="font-serif text-3xl">{verdict.kind === "hold" ? "–" : verdict.newOutfits.length}</dd>
        </div>
        <div className="rounded-xl bg-paper p-3">
          <dt className="text-[11px] uppercase tracking-wide text-muted">Look-alikes owned</dt>
          <dd className="font-serif text-3xl">{verdict.duplicates.length}</dd>
        </div>
        <div className="rounded-xl bg-paper p-3">
          <dt className="text-[11px] uppercase tracking-wide text-muted">Cost / wear</dt>
          <dd className="font-serif text-3xl">
            {verdict.costPerWear === null || verdict.kind === "hold" ? "–" : `$${verdict.costPerWear.toFixed(verdict.costPerWear < 10 ? 2 : 0)}`}
          </dd>
        </div>
      </dl>
      <ul className="mt-4 space-y-1.5 text-sm">
        {verdict.reasons.map((r) => (
          <li key={r} className="flex gap-2">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted" />
            {r}
          </li>
        ))}
      </ul>
      {verdict.duplicates.length > 0 && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-paper p-3 text-sm">
          <Copy size={16} aria-hidden className="text-skip" />
          Already in your closet: {verdict.duplicates.map((d) => `${d.name} (${colorName(d.color)})`).join(", ")}
        </p>
      )}
    </section>
  );
}

function stepLabel(s: StepStatus | undefined): string {
  if (!s || s.state === "waiting") return "Waiting";
  if (s.state === "running") return "Rendering…";
  if (s.state === "done") return s.split ? `Done in ${Math.round(s.ms / 1000)}s (separate layer)` : `Done in ${Math.round(s.ms / 1000)}s`;
  return s.message;
}

export function RenderTimeline({ plan, statuses }: { plan: RenderPlan; statuses: Record<string, StepStatus> }) {
  if (plan.steps.length === 0) return null;
  return (
    <section aria-label="Render plan" className="rounded-card border border-line bg-card p-5">
      <h3 className="flex items-center gap-2 font-semibold">
        <Layers size={18} aria-hidden /> Render plan: {plan.credits} try-on{plan.credits === 1 ? "" : "s"}
        {plan.sharedSteps > 0 && <span className="text-sm font-normal text-muted">({plan.sharedSteps} shared, saved)</span>}
      </h3>
      <p className="mt-1 text-xs text-muted">Layers go on bottom → top → outer so an outer layer is never replaced. Looks that start the same share those steps.</p>
      <ol className="mt-3 space-y-2" aria-live="polite">
        {plan.steps.map((step) => {
          const s = statuses[step.key];
          const depth = step.key.split(">").length - 1;
          return (
            <li key={step.key} className="flex items-center gap-2 text-sm" style={{ paddingLeft: depth * 18 }}>
              {s?.state === "running" ? (
                <Loader2 size={16} className="animate-spin text-accent" aria-hidden />
              ) : s?.state === "done" ? (
                <Check size={16} className="text-buy" aria-hidden />
              ) : s?.state === "failed" ? (
                <X size={16} className="text-skip" aria-hidden />
              ) : (
                <Shirt size={16} className="text-muted" aria-hidden />
              )}
              <span>{depth === 0 ? "Your photo" : "Previous look"} + {step.garment.name}</span>
              <span className="ml-auto text-xs text-muted">{stepLabel(s)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function OutfitResults({
  plan,
  statuses,
  personPhoto,
  totalOutfits,
}: {
  plan: RenderPlan;
  statuses: Record<string, StepStatus>;
  personPhoto: string;
  totalOutfits: number;
}) {
  return (
    <div>
    <p className="mb-2 text-sm text-muted">
      Showing {plan.outfits.length} of {totalOutfits} new outfit{totalOutfits === 1 ? "" : "s"} on you — the ones that share the most layers, to stay within 4 try-ons per check.
    </p>
    <div className="grid gap-4 sm:grid-cols-2">
      {plan.outfits.map((outfit, i) => {
        const leaf = plan.outfitLeafKeys[i];
        const s = statuses[leaf];
        const names = outfit.garments.map((g) => g.name).join(" + ");
        return (
          <figure key={leaf} className="overflow-hidden rounded-card border border-line bg-card">
            <div className="relative aspect-[2/3] bg-paper">
              {s?.state === "done" ? (
                <ReactCompareSlider
                  aria-label={`Before and after: ${names}`}
                  itemOne={<ReactCompareSliderImage src={personPhoto} alt="Original photo" />}
                  itemTwo={<ReactCompareSliderImage src={s.resultUrl} alt={`AI-generated try-on preview of ${names}`} />}
                  defaultPosition={18}
                  className="h-full"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted">
                  {s?.state === "failed" ? (
                    <>
                      <X aria-hidden /> {s.message}
                    </>
                  ) : (
                    <>
                      <Loader2 className="animate-spin" aria-hidden /> Rendering look {i + 1}… usually about 20 seconds per layer
                    </>
                  )}
                </div>
              )}
              <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">AI-generated preview</span>
            </div>
            <figcaption className="p-3 text-sm">
              <p className="font-medium">Look {i + 1}</p>
              <p className="text-muted">{names}</p>
              {s?.state === "done" && s.split && (
                <p className="mt-1 text-xs text-think">The engine wouldn&apos;t layer this on the previous look, so this piece is shown on your original photo and the look is incomplete.</p>
              )}
            </figcaption>
          </figure>
        );
      })}
    </div>
    </div>
  );
}

/**
 * Every new outfit the item unlocks, as a flat lay of the actual garments — no
 * try-on credits needed. Rendered looks are a subset of these.
 */
export function OutfitBoard({
  outfits,
  imageFor,
  highlightId,
}: {
  outfits: Outfit[];
  imageFor: (garmentId: string) => string | undefined;
  highlightId: string;
}) {
  if (outfits.length === 0) return null;
  return (
    <section aria-label="All new outfits" className="rounded-card border border-line bg-card p-5">
      <h3 className="font-semibold">All {outfits.length} new outfit{outfits.length === 1 ? "" : "s"} it unlocks</h3>
      <p className="mt-1 text-xs text-muted">Flat lays of the pieces you own plus the item (outlined). Free to compute — no try-ons used.</p>
      <ol className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {outfits.map((o, i) => (
          <li key={o.garments.map((g) => g.id).join("+")} className="rounded-xl bg-paper p-2">
            <div className="flex gap-1">
              {o.garments.map((g) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={g.id}
                  src={imageFor(g.id)}
                  alt={g.name}
                  className={`aspect-square min-w-0 flex-1 rounded-lg bg-white object-contain p-1 ${g.id === highlightId ? "ring-2 ring-accent" : ""}`}
                />
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-muted">
              <span className="font-medium text-ink">Outfit {i + 1}</span> · {o.reasons[0]}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Ask-a-friend: share the verdict as text (native share sheet, or copy to clipboard). */
export function ShareVerdict({ verdict, itemName, price }: { verdict: Verdict; itemName: string; price: number | null }) {
  const text = `${BADGE[verdict.kind].label}: "${itemName}"${price !== null ? ` ($${price.toFixed(2)})` : ""} — ${verdict.newOutfits.length} new outfit${verdict.newOutfits.length === 1 ? "" : "s"} with my closet, ${verdict.duplicates.length} look-alike${verdict.duplicates.length === 1 ? "" : "s"} already owned. Would you buy it? (checked with ClosetCheck)`;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm"
      onClick={async () => {
        if (navigator.share) {
          await navigator.share({ text, url: "https://closetcheck.vercel.app" }).catch(() => undefined);
        } else {
          await navigator.clipboard.writeText(`${text} https://closetcheck.vercel.app`);
          alert("Copied — paste it to a friend.");
        }
      }}
    >
      <Share2 size={14} aria-hidden /> Ask a friend
    </button>
  );
}
