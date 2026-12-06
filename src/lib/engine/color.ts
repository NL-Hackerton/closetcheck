import type { Rgb } from "./types";

type Lab = { l: number; a: number; b: number };

function toLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab({ r, g, b }: Rgb): Lab {
  const R = toLinear(r);
  const G = toLinear(g);
  const B = toLinear(b);
  // sRGB D65 → XYZ, normalised by the D65 white point.
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** CIE76 colour difference. Below ~15 two garment colours read as "the same colour". */
export function deltaE(c1: Rgb, c2: Rgb): number {
  const p = rgbToLab(c1);
  const q = rgbToLab(c2);
  return Math.hypot(p.l - q.l, p.a - q.a, p.b - q.b);
}

export function chroma(c: Rgb): number {
  const { a, b } = rgbToLab(c);
  return Math.hypot(a, b);
}

/** Hue angle in degrees (0–360) in Lab space. */
export function hue(c: Rgb): number {
  const { a, b } = rgbToLab(c);
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return h < 0 ? h + 360 : h;
}

/** Neutrals (white, black, grey, beige, navy, denim blue, camel) pair with almost anything. */
export function isNeutral(c: Rgb): boolean {
  const { l, a, b } = rgbToLab(c);
  const ch = Math.hypot(a, b);
  if (ch < 12) return true; // greys, white, black
  if (l < 30 && ch < 30) return true; // navy, very dark colours
  const h = hue(c);
  if (h > 55 && h < 95 && ch < 35) return true; // beige, camel, khaki
  if (h > 240 && h < 300 && ch < 40 && l < 60) return true; // denim and dusty blues
  return false;
}

export type Harmony = { ok: boolean; score: number; reason: string };

/** Simple, explainable colour pairing rules used for outfit scoring. */
export function harmony(c1: Rgb, c2: Rgb): Harmony {
  if (isNeutral(c1) || isNeutral(c2)) return { ok: true, score: 1, reason: "neutral pairing" };
  let d = Math.abs(hue(c1) - hue(c2));
  if (d > 180) d = 360 - d;
  if (d <= 35) return { ok: true, score: 0.8, reason: "tonal colours" };
  if (d >= 150) return { ok: true, score: 0.7, reason: "complementary colours" };
  return { ok: false, score: 0.2, reason: "competing colours" };
}

const NAMED: Array<[string, Rgb]> = [
  ["white", { r: 245, g: 245, b: 240 }],
  ["cream", { r: 238, g: 230, b: 210 }],
  ["beige", { r: 210, g: 190, b: 160 }],
  ["camel", { r: 190, g: 145, b: 95 }],
  ["brown", { r: 110, g: 75, b: 50 }],
  ["black", { r: 25, g: 25, b: 25 }],
  ["grey", { r: 140, g: 140, b: 140 }],
  ["navy", { r: 30, g: 40, b: 75 }],
  ["denim blue", { r: 80, g: 115, b: 165 }],
  ["light blue", { r: 160, g: 195, b: 230 }],
  ["olive", { r: 95, g: 105, b: 60 }],
  ["green", { r: 50, g: 130, b: 70 }],
  ["red", { r: 180, g: 35, b: 40 }],
  ["burgundy", { r: 110, g: 25, b: 40 }],
  ["pink", { r: 235, g: 160, b: 180 }],
  ["yellow", { r: 235, g: 200, b: 60 }],
  ["orange", { r: 225, g: 120, b: 45 }],
  ["purple", { r: 110, g: 70, b: 140 }],
];

export function colorName(c: Rgb): string {
  let best = NAMED[0];
  let bestD = Infinity;
  for (const entry of NAMED) {
    const d = deltaE(c, entry[1]);
    if (d < bestD) {
      bestD = d;
      best = entry;
    }
  }
  return best[0];
}

export function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}
