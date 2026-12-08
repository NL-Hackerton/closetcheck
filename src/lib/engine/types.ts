export type Category = "top" | "bottom" | "outerwear" | "dress";

/** 1 = casual, 2 = smart casual, 3 = dressy. */
export type Formality = 1 | 2 | 3;

export type Rgb = { r: number; g: number; b: number };

export type Garment = {
  id: string;
  name: string;
  category: Category;
  formality: Formality;
  color: Rgb;
  /** Stripes, checks, florals… Two prints rarely work together; a print counts as its dominant colour otherwise. */
  patterned?: boolean;
};

/** Problems found in a photo before any credit is spent. */
export type PhotoIssue = "low_resolution" | "too_dark" | "too_bright" | "blurry" | "not_portrait";

export type Candidate = Garment & {
  price: number | null;
  photoIssues: PhotoIssue[];
  /** True when the user picked a kind the try-on engine does not support (shoes, bags…). */
  unsupportedKind: boolean;
};

/** A complete look: garments in wearing order (bottom → top/dress → outerwear). */
export type Outfit = { garments: Garment[]; score: number; reasons: string[] };

export type VerdictKind = "buy" | "think_twice" | "skip" | "hold";

export type Verdict = {
  kind: VerdictKind;
  headline: string;
  reasons: string[];
  newOutfits: Outfit[];
  duplicates: Garment[];
  costPerWear: number | null;
  estimatedWears: number;
};

export type RenderStep = {
  /** Stable key for this node of the render tree; also the idempotency seed. */
  key: string;
  /** Step whose result is the person photo for this step, or null for the shopper photo. */
  parentKey: string | null;
  garment: Garment;
};

export type RenderPlan = {
  steps: RenderStep[];
  /** For each planned outfit, the key of the step that produces its final image. */
  outfitLeafKeys: string[];
  outfits: Outfit[];
  credits: number;
  sharedSteps: number;
};
