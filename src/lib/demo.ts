import type { Candidate, Garment } from "@/lib/engine/types";
import renders from "./demo-renders.json";

/** All people shown in the demo are AI-generated, fictional adults. */
export type Persona = {
  id: string;
  name: string;
  blurb: string;
  photo: string;
  closet: Array<Garment & { image: string }>;
  listings: Array<Candidate & { image: string; seller: string; condition: string }>;
};

const garment = (
  id: string,
  name: string,
  category: Garment["category"],
  formality: Garment["formality"],
  rgb: [number, number, number],
): Garment & { image: string } => ({
  id,
  name,
  category,
  formality,
  color: { r: rgb[0], g: rgb[1], b: rgb[2] },
  image: `/demo/garments/${id}.jpg`,
});

const listing = (
  g: Garment & { image: string },
  price: number,
  seller: string,
  condition: string,
): Candidate & { image: string; seller: string; condition: string } => ({
  ...g,
  price,
  seller,
  condition,
  photoIssues: [],
  unsupportedKind: false,
});

export const PERSONAS: Persona[] = [
  {
    id: "dev",
    name: "Dev",
    blurb: "Works from home, wants fewer but better pieces",
    photo: "/demo/people/model-b.jpg",
    closet: [
      garment("navy-chinos", "Navy chinos", "bottom", 2, [36, 43, 61]),
      garment("straight-jeans", "Mid-blue straight jeans", "bottom", 1, [76, 106, 145]),
      garment("white-shirt", "White button-up shirt", "top", 2, [237, 238, 242]),
      garment("olive-overshirt", "Olive utility overshirt", "outerwear", 1, [82, 85, 56]),
    ],
    listings: [
      listing({ ...garment("resale-plaid-shirt", "Red flannel plaid shirt", "top", 1, [79, 27, 41]), patterned: true }, 18, "thriftbysam", "Very good"),
    ],
  },
  {
    id: "mia",
    name: "Mia",
    blurb: "Capsule-ish closet, buys most things secondhand",
    photo: "/demo/people/model-a.jpg",
    closet: [
      garment("straight-jeans", "Mid-blue straight jeans", "bottom", 1, [76, 106, 145]),
      garment("black-wide-trousers", "Black wide-leg trousers", "bottom", 2, [28, 28, 28]),
      garment("black-midi-skirt", "Black pleated midi skirt", "bottom", 2, [25, 25, 25]),
      garment("cream-knit", "Cream chunky knit", "top", 1, [236, 228, 213]),
      garment("white-shirt", "White button-up shirt", "top", 2, [237, 238, 242]),
    ],
    listings: [
      listing(garment("resale-blue-jeans", "Mid-blue straight jeans", "bottom", 1, [69, 89, 115]), 25, "denimdrawer", "Good"),
      listing(garment("resale-camel-coat", "Camel wool long coat", "outerwear", 2, [138, 107, 82]), 45, "vintage_aisle", "Good, light pilling"),
      listing({ ...garment("resale-striped-top", "Navy striped long-sleeve top", "top", 1, [73, 87, 106]), patterned: true }, 12, "closetclearout", "Like new"),
    ],
  },
];

/** Pre-rendered try-on images (original Clothsy output bytes), keyed by persona and render-tree step. */
export const DEMO_RENDERS: Record<string, { url: string; split: boolean }> = renders;

export function demoRenderKey(personaId: string, stepKey: string): string {
  return `${personaId}:${stepKey}`;
}
