"use client";

import type { PhotoIssue, Rgb } from "@/lib/engine/types";

const MAX_SIDE = 1536;
const MAX_BYTES = 3.8 * 1024 * 1024;

/**
 * Decode any browser-readable image, apply EXIF orientation, downscale to at most
 * 1536px on the long side and re-encode as JPEG under the 4 MB API limit.
 * (Only shopper and garment inputs go through here; try-on results never do.)
 */
export async function prepareImage(file: Blob): Promise<{ blob: Blob; width: number; height: number; bitmap: ImageBitmap }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  let quality = 0.9;
  let blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
  while (blob.size > MAX_BYTES && quality > 0.5) {
    quality -= 0.1;
    blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
  }
  return { blob, width, height, bitmap };
}

function sample(bitmap: ImageBitmap, size = 96): ImageData {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.drawImage(bitmap, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size);
}

/**
 * Dominant garment colour: centre-weighted average of pixels that differ from
 * the photo's border colour (the background), bucketed to find the main hue.
 */
export function dominantColor(bitmap: ImageBitmap): Rgb {
  const size = 96;
  const { data } = sample(bitmap, size);
  const px = (x: number, y: number) => {
    const i = (y * size + x) * 4;
    return [data[i], data[i + 1], data[i + 2]] as const;
  };
  let br = 0, bg = 0, bb = 0, n = 0;
  for (let i = 0; i < size; i++) {
    for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]] as const) {
      const [r, g, b] = px(x, y);
      br += r; bg += g; bb += b; n++;
    }
  }
  const border = [br / n, bg / n, bb / n];
  const buckets: Record<string, { r: number; g: number; b: number; w: number }> = {};
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = px(x, y);
      const fromBg = Math.hypot(r - border[0], g - border[1], b - border[2]);
      if (fromBg < 40) continue;
      const cx = (x - size / 2) / (size / 2);
      const cy = (y - size / 2) / (size / 2);
      const w = 1.5 - Math.min(1, Math.hypot(cx, cy));
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const bucket = (buckets[key] ??= { r: 0, g: 0, b: 0, w: 0 });
      bucket.r += r * w; bucket.g += g * w; bucket.b += b * w; bucket.w += w;
    }
  }
  let best: { r: number; g: number; b: number; w: number } | null = null;
  for (const bucket of Object.values(buckets)) if (!best || bucket.w > best.w) best = bucket;
  if (!best || best.w === 0) return { r: border[0], g: border[1], b: border[2] };
  return { r: best.r / best.w, g: best.g / best.w, b: best.b / best.w };
}

/** Cheap checks run before spending a credit. */
export function photoIssues(bitmap: ImageBitmap, kind: "person" | "garment"): PhotoIssue[] {
  const issues: PhotoIssue[] = [];
  if (Math.min(bitmap.width, bitmap.height) < 400) issues.push("low_resolution");
  if (kind === "person" && bitmap.height < bitmap.width * 1.15) issues.push("not_portrait");

  const size = 96;
  const { data } = sample(bitmap, size);
  const lum: number[] = [];
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    lum.push(l);
    sum += l;
  }
  const mean = sum / lum.length;
  if (mean < 50) issues.push("too_dark");
  if (mean > 235 && kind === "person") issues.push("too_bright");

  // Variance of the Laplacian: low values mean a blurry photo.
  let lapSum = 0, lapSq = 0, count = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const c = lum[y * size + x];
      const lap = lum[(y - 1) * size + x] + lum[(y + 1) * size + x] + lum[y * size + x - 1] + lum[y * size + x + 1] - 4 * c;
      lapSum += lap; lapSq += lap * lap; count++;
    }
  }
  const variance = lapSq / count - (lapSum / count) ** 2;
  if (variance < 20) issues.push("blurry");
  return issues;
}
