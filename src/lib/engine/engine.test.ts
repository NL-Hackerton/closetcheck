import { describe, expect, it } from "vitest";
import { planRenders, MAX_CREDITS_PER_CHECK } from "./planner";
import type { Candidate, Garment } from "./types";
import { decide, newOutfits } from "./verdict";

const g = (id: string, category: Garment["category"], color: [number, number, number], formality: Garment["formality"] = 1): Garment => ({
  id,
  name: id,
  category,
  formality,
  color: { r: color[0], g: color[1], b: color[2] },
});

const candidate = (base: Garment, price: number | null = 30): Candidate => ({ ...base, price, photoIssues: [], unsupportedKind: false });

const closet: Garment[] = [
  g("jeans", "bottom", [80, 115, 165]),
  g("black-trousers", "bottom", [25, 25, 25], 2),
  g("white-tee", "top", [245, 245, 240]),
  g("cream-knit", "top", [238, 230, 210]),
];

describe("verdict", () => {
  it("skips a near-identical second pair of jeans", () => {
    const v = decide(candidate(g("thrift-jeans", "bottom", [84, 118, 160])), closet);
    expect(v.kind).toBe("skip");
    expect(v.duplicates.map((d) => d.id)).toEqual(["jeans"]);
    expect(v.newOutfits).toHaveLength(0);
  });

  it("counts outfits a new colour unlocks", () => {
    const v = decide(candidate(g("striped-top", "top", [30, 40, 75])), closet);
    expect(v.duplicates).toHaveLength(0);
    expect(v.newOutfits.length).toBeGreaterThan(0);
    expect(v.kind).not.toBe("skip");
  });

  it("holds when the listing photo is unreliable", () => {
    const c = { ...candidate(g("coat", "outerwear", [190, 145, 95])), photoIssues: ["too_dark" as const] };
    expect(decide(c, closet).kind).toBe("hold");
  });

  it("does not count looks that clash in formality", () => {
    const gown = g("sequin-top", "top", [235, 200, 60], 3);
    const onlyJeans = [g("jeans", "bottom", [80, 115, 165], 1)];
    expect(newOutfits(gown, onlyJeans).outfits).toHaveLength(0);
  });
});

describe("render planner", () => {
  it("shares the candidate prefix when the candidate is the lowest layer", () => {
    const skirt = g("olive-skirt", "bottom", [95, 105, 60]);
    const { outfits } = newOutfits(skirt, closet);
    const plan = planRenders(outfits);
    expect(plan.outfits).toHaveLength(2);
    expect(plan.credits).toBe(3);
    expect(plan.sharedSteps).toBe(1);
  });

  it("renders outer layers last and stays within the credit cap", () => {
    const coat = g("coat", "outerwear", [190, 145, 95]);
    const { outfits } = newOutfits(coat, closet);
    const plan = planRenders(outfits);
    expect(plan.credits).toBeLessThanOrEqual(MAX_CREDITS_PER_CHECK);
    for (const step of plan.steps) {
      if (step.garment.id === "coat") {
        expect(plan.steps.some((s) => s.parentKey === step.key)).toBe(false);
      }
    }
  });
});

describe("verdict edge cases", () => {
  it("holds instead of skipping when the closet has nothing to pair with", () => {
    const tops = [g("white-tee", "top", [245, 245, 240]), g("cream-knit", "top", [238, 230, 210])];
    const v = decide(candidate(g("navy-top", "top", [30, 40, 75])), tops);
    expect(v.kind).toBe("hold");
  });

  it("pairs a dress with owned outer layers only", () => {
    const withCoat = [...closet, g("trench", "outerwear", [190, 160, 120])];
    expect(newOutfits(g("black-dress", "dress", [25, 25, 25]), withCoat).outfits).toHaveLength(1);
    expect(decide(candidate(g("black-dress", "dress", [25, 25, 25])), closet).kind).toBe("hold");
  });
});

describe("prints", () => {
  it("does not pair two prints, but pairs a print with plain pieces", () => {
    const plaid = { ...g("plaid-shirt", "top", [79, 27, 41]), patterned: true };
    const plainJeans = g("jeans", "bottom", [80, 115, 165]);
    const checkedTrousers = { ...g("checked-trousers", "bottom", [90, 90, 90]), patterned: true };
    expect(newOutfits(plaid, [plainJeans]).outfits).toHaveLength(1);
    expect(newOutfits(plaid, [checkedTrousers]).outfits).toHaveLength(0);
  });
});
