"use client";

import { useMemo, useState } from "react";
import { DEMO_RENDERS, PERSONAS, demoRenderKey } from "@/lib/demo";
import { buildPlan, planRenders } from "@/lib/engine/planner";
import { decide } from "@/lib/engine/verdict";
import type { StepStatus } from "@/lib/client/render";
import { GarmentTile, OutfitBoard, OutfitResults, RenderTimeline, ShareVerdict, VerdictCard } from "./check-view";

export function DemoPanel() {
  const [personaId, setPersonaId] = useState(PERSONAS[0].id);
  const persona = PERSONAS.find((p) => p.id === personaId) ?? PERSONAS[0];
  const [listingId, setListingId] = useState(persona.listings[0].id);
  const listing = persona.listings.find((l) => l.id === listingId) ?? persona.listings[0];

  const { verdict, plan, statuses } = useMemo(() => {
    const verdict = decide(listing, persona.closet);
    const planned = planRenders(verdict.newOutfits);
    // Only show looks whose every layer was pre-rendered; the live flow renders the rest.
    const rendered = planned.outfits.filter((_, i) => DEMO_RENDERS[demoRenderKey(persona.id, planned.outfitLeafKeys[i])]);
    const plan = rendered.length === planned.outfits.length ? planned : buildPlan(rendered);
    const statuses: Record<string, StepStatus> = {};
    for (const step of plan.steps) {
      const r = DEMO_RENDERS[demoRenderKey(persona.id, step.key)];
      statuses[step.key] = r
        ? { state: "done", resultUrl: r.url, ms: 20000, split: r.split }
        : { state: "failed", message: "Not pre-rendered — try it live in My closet.", code: "NOT_RENDERED" };
    }
    return { verdict, plan, statuses };
  }, [listing, persona]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">1. Pick a shopper</legend>
          <div className="grid grid-cols-2 gap-3">
            {PERSONAS.map((p) => (
              <label
                key={p.id}
                className={`cursor-pointer overflow-hidden rounded-card border bg-card ${p.id === persona.id ? "border-accent ring-2 ring-accent" : "border-line"}`}
              >
                <input
                  type="radio"
                  name="persona"
                  value={p.id}
                  checked={p.id === persona.id}
                  onChange={() => {
                    setPersonaId(p.id);
                    setListingId(p.listings[0].id);
                  }}
                  className="sr-only"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.photo} alt={`${p.name}, an AI-generated demo shopper`} className="aspect-[3/4] w-full object-cover object-top" />
                <span className="block px-3 py-2 text-sm">
                  <strong>{p.name}</strong>
                  <span className="block text-xs text-muted">{p.blurb}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <section>
          <h3 className="mb-2 text-sm font-semibold">{persona.name}&apos;s closet</h3>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {persona.closet.map((g) => (
              <GarmentTile key={g.id} garment={g} image={g.image} />
            ))}
          </div>
        </section>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">2. Pick a secondhand listing</legend>
          <div className="grid grid-cols-3 gap-3">
            {persona.listings.map((l) => (
              <label key={l.id} className={`cursor-pointer rounded-card ${l.id === listing.id ? "ring-2 ring-accent" : ""}`}>
                <input type="radio" name="listing" value={l.id} checked={l.id === listing.id} onChange={() => setListingId(l.id)} className="sr-only" />
                <GarmentTile garment={l} image={l.image} tag={`$${l.price}`} />
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="space-y-4">
        <VerdictCard verdict={verdict} price={listing.price} />
        <div className="flex justify-end"><ShareVerdict verdict={verdict} itemName={listing.name} price={listing.price} /></div>
        {plan.steps.length > 0 ? (
          <>
            <OutfitResults plan={plan} statuses={statuses} personPhoto={persona.photo} totalOutfits={verdict.newOutfits.length} />
            <RenderTimeline plan={plan} statuses={statuses} />
          </>
        ) : (
          <p className="rounded-card border border-dashed border-line p-5 text-sm text-muted">
            Nothing to render: ClosetCheck skips the try-on when the item adds no new outfit, so no credits are spent.
          </p>
        )}
        <OutfitBoard
          outfits={verdict.newOutfits}
          highlightId={listing.id}
          imageFor={(id) => (id === listing.id ? listing.image : persona.closet.find((g) => g.id === id)?.image)}
        />
      </div>
    </div>
  );
}
