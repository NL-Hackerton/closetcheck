import type { Garment, Outfit, RenderPlan, RenderStep } from "./types";
import { LAYER } from "./verdict";

/** Most credits one check may spend. */
export const MAX_CREDITS_PER_CHECK = 4;

function sequence(outfit: Outfit): Garment[] {
  return [...outfit.garments].sort((a, b) => LAYER[a.category] - LAYER[b.category]);
}

/** Build the shared-prefix render tree for a set of outfits. */
export function buildPlan(outfits: Outfit[]): RenderPlan {
  const steps: RenderStep[] = [];
  const byKey: Record<string, RenderStep> = {};
  const outfitLeafKeys: string[] = [];
  let nodeVisits = 0;

  for (const outfit of outfits) {
    let parentKey: string | null = null;
    for (const garment of sequence(outfit)) {
      nodeVisits++;
      const key: string = parentKey === null ? garment.id : `${parentKey}>${garment.id}`;
      if (!byKey[key]) {
        const step: RenderStep = { key, parentKey, garment };
        byKey[key] = step;
        steps.push(step);
      }
      parentKey = key;
    }
    if (parentKey !== null) outfitLeafKeys.push(parentKey);
  }
  return { steps, outfitLeafKeys, outfits, credits: steps.length, sharedSteps: nodeVisits - steps.length };
}

/**
 * Pick up to two outfits to render: the best-scoring look, plus the partner that
 * keeps the plan cheapest (most shared prefix), never exceeding the credit cap.
 */
export function planRenders(ranked: Outfit[], maxOutfits = 2): RenderPlan {
  if (ranked.length === 0) return buildPlan([]);
  const first = ranked[0];
  if (maxOutfits === 1 || ranked.length === 1) return buildPlan([first]);

  let best: RenderPlan | null = null;
  for (const other of ranked.slice(1)) {
    const plan = buildPlan([first, other]);
    if (plan.credits > MAX_CREDITS_PER_CHECK) continue;
    if (!best || plan.credits < best.credits) best = plan;
  }
  return best ?? buildPlan([first]);
}
