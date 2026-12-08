import { colorName, deltaE, harmony } from "./color";
import type { Candidate, Category, Garment, Outfit, Verdict } from "./types";

/** Wearing order: lower layers are rendered first so outer layers are never replaced. */
export const LAYER: Record<Category, number> = { bottom: 1, top: 2, dress: 2, outerwear: 3 };

const DUPLICATE_DELTA_E = 15;
const GOOD_OUTFIT = 0.6;
/** [assumption] wears per season for one outfit the shopper actually likes. */
const WEARS_PER_OUTFIT = 4;
const HIGH_COST_PER_WEAR = 10;

export function isDuplicate(a: Garment, b: Garment): boolean {
  return a.category === b.category && deltaE(a.color, b.color) < DUPLICATE_DELTA_E;
}

function pairScore(a: Garment, b: Garment): { score: number; reasons: string[] } {
  const h = harmony(a.color, b.color);
  const gap = Math.abs(a.formality - b.formality);
  const formality = gap === 0 ? 1 : gap === 1 ? 0.75 : 0.1;
  const reasons = [`${colorName(a.color)} + ${colorName(b.color)}: ${h.reason}`];
  if (gap >= 2) reasons.push(`${a.name} and ${b.name} are far apart in formality`);
  // Print + print clashes; a print next to a plain piece reads as the plain piece's backdrop.
  const prints = a.patterned && b.patterned ? 0.2 : 1;
  if (prints < 1) reasons.push(`${a.name} and ${b.name} are both prints`);
  return { score: h.score * formality * prints, reasons };
}

function scoreOutfit(garments: Garment[]): Outfit {
  let score = 1;
  const reasons: string[] = [];
  for (let i = 0; i < garments.length; i++) {
    for (let j = i + 1; j < garments.length; j++) {
      const p = pairScore(garments[i], garments[j]);
      score = Math.min(score, p.score);
      reasons.push(...p.reasons);
    }
  }
  const ordered = [...garments].sort((x, y) => LAYER[x.category] - LAYER[y.category]);
  return { garments: ordered, score, reasons };
}

/**
 * Every complete look that contains `item`, built from `item` plus the closet:
 * a top with an owned bottom, a bottom with an owned top, a dress with an owned
 * outer layer, or an outer layer over an owned top + bottom or dress.
 */
export function outfitsWith(item: Garment, closet: Garment[]): Outfit[] {
  const pool = closet.filter((g) => g.id !== item.id);
  const by = (c: Category) => pool.filter((g) => g.category === c);
  const bases: Garment[][] = [];
  switch (item.category) {
    case "top":
      for (const b of by("bottom")) bases.push([item, b]);
      break;
    case "bottom":
      for (const t of by("top")) bases.push([t, item]);
      break;
    case "dress":
      for (const o of by("outerwear")) bases.push([item, o]);
      break;
    case "outerwear":
      for (const t of by("top")) for (const b of by("bottom")) bases.push([t, b, item]);
      for (const d of by("dress")) bases.push([d, item]);
      return bases.map(scoreOutfit).filter((o) => o.score >= GOOD_OUTFIT);
  }
  const looks: Outfit[] = [];
  for (const base of bases) {
    const plain = scoreOutfit(base);
    if (plain.score >= GOOD_OUTFIT) looks.push(plain);
  }
  return looks;
}

/** Outfits the candidate makes possible that a garment already owned could not. */
export function newOutfits(candidate: Garment, closet: Garment[]): { outfits: Outfit[]; duplicates: Garment[] } {
  const duplicates = closet.filter((g) => isDuplicate(candidate, g));
  const withCandidate = outfitsWith(candidate, closet);
  const outfits = withCandidate.filter((look) => {
    const rest = look.garments.filter((g) => g.id !== candidate.id);
    return !duplicates.some((dup) => {
      const swapped = scoreOutfit([...rest, dup]);
      return swapped.score >= GOOD_OUTFIT;
    });
  });
  outfits.sort((a, b) => b.score - a.score);
  return { outfits, duplicates };
}

export function decide(candidate: Candidate, closet: Garment[]): Verdict {
  const { outfits, duplicates } = newOutfits(candidate, closet);
  const estimatedWears = Math.max(1, outfits.length) * WEARS_PER_OUTFIT;
  const costPerWear = candidate.price === null ? null : candidate.price / estimatedWears;
  const reasons: string[] = [];

  const holdReasons: string[] = [];
  if (candidate.unsupportedKind) holdReasons.push("Try-on only covers tops, bottoms, dresses and outer layers.");
  if (candidate.photoIssues.length > 0) {
    holdReasons.push(`The listing photo is ${candidate.photoIssues.map((i) => i.replace("_", " ")).join(", ")}, so the preview may not match the real item.`);
  }
  if (closet.length < 2) holdReasons.push("Add at least two pieces you own so there is something to match against.");
  else {
    const has = (c: Garment["category"]) => closet.some((g) => g.category === c);
    const partner: Record<Garment["category"], string | null> = {
      top: has("bottom") ? null : "a bottom",
      bottom: has("top") ? null : "a top",
      dress: has("outerwear") ? null : "an outer layer",
      outerwear: (has("top") && has("bottom")) || has("dress") ? null : "a top and a bottom (or a dress)",
    };
    const missing = candidate.unsupportedKind ? null : partner[candidate.category];
    if (missing) holdReasons.push(`Add ${missing} you own so there is something to pair it with.`);
  }

  const base = { newOutfits: outfits, duplicates, costPerWear, estimatedWears };

  if (holdReasons.length > 0) {
    return { ...base, kind: "hold", headline: "Not enough to judge yet", reasons: holdReasons };
  }

  if (duplicates.length > 0) {
    reasons.push(`You already own ${duplicates.map((d) => d.name).join(", ")} in a very similar colour.`);
  }
  reasons.push(
    outfits.length === 0
      ? "It doesn't create any good outfit you can't already make."
      : `It unlocks ${outfits.length} new outfit${outfits.length === 1 ? "" : "s"} with clothes you own.`,
  );
  if (costPerWear !== null) {
    reasons.push(`About $${costPerWear.toFixed(2)} per wear if you wear each new outfit ${WEARS_PER_OUTFIT} times.`);
  }
  reasons.push("Fit and size can't be judged from a photo. Check the measurements in the listing.");

  if (outfits.length === 0 || (duplicates.length > 0 && outfits.length <= 1)) {
    const headline = duplicates.length > 0 ? "Skip — your closet already covers this" : "Skip — it doesn't go with what you own";
    return { ...base, kind: "skip", headline, reasons };
  }
  if (outfits.length <= 2 || (costPerWear !== null && costPerWear > HIGH_COST_PER_WEAR)) {
    return { ...base, kind: "think_twice", headline: "Think twice — it adds a little", reasons };
  }
  return { ...base, kind: "buy", headline: "Buy — it earns its place", reasons };
}
