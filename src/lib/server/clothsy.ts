import "server-only";
import { Clothsy, ClothsyError } from "clothsy-ai";

let client: Clothsy | null = null;

export function clothsy(): Clothsy {
  if (!client) {
    const apiKey = process.env.CLOTHSY_API_KEY;
    if (!apiKey) throw new Error("CLOTHSY_API_KEY is not set");
    client = new Clothsy({ apiKey, maxRetries: 2 });
  }
  return client;
}

/** Hosts whose images we are willing to fetch server-side (try-on results only). */
const RESULT_HOSTS: Record<string, true> = { "api.clothsyai.fabricvton.com": true };

export function isClothsyResultUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && RESULT_HOSTS[u.hostname] === true && u.pathname.startsWith("/i/");
  } catch {
    return false;
  }
}

export type ApiFailure = { error: string; code: string; status: number };

const FRIENDLY: Record<string, string> = {
  PERSON_PHOTO_REJECTED: "We couldn't find exactly one adult in that photo. Try a clear, full-length photo of just you.",
  GARMENT_REJECTED: "This item can't be tried on. Try a photo that shows only the garment.",
  IMAGE_REJECTED: "That image can't be used for a try-on. Try a sharper photo.",
  UNSUPPORTED_IMAGE: "Please use a JPEG or PNG image.",
  IMAGE_TOO_LARGE: "That image is larger than 4 MB.",
  INVALID_IMAGE_ID: "The photo expired (uploads last 24 hours). Please add it again.",
  INSUFFICIENT_CREDITS: "The demo has used up its live try-on credits. Pre-rendered looks are still available.",
  RATE_LIMITED: "Lots of try-ons right now. Please wait a few seconds.",
  CONSENT_REQUIRED: "Please confirm consent before trying on.",
};

export function toFailure(err: unknown): ApiFailure {
  if (err instanceof ClothsyError) {
    return {
      code: err.code,
      error: FRIENDLY[err.code] ?? err.message,
      status: err.status && err.status >= 400 ? err.status : 502,
    };
  }
  return { code: "INTERNAL_ERROR", error: "Something went wrong. Please try again.", status: 500 };
}
