"use client";

import type { RenderPlan, RenderStep } from "@/lib/engine/types";
import { ApiError, chainResult, getTryOn, reserveTryOns, startTryOn } from "./api";

export type StepStatus =
  | { state: "waiting" }
  | { state: "running"; startedAt: number }
  /**
   * `split`: this layer (or one below it) was refused as a chained photo and was
   * rendered on the shopper's original photo instead, so the look is incomplete.
   */
  | { state: "done"; resultUrl: string; ms: number; split: boolean }
  | { state: "failed"; message: string; code: string };

export type RenderInputs = {
  personImageId: string;
  /** Uploaded image id for every garment in the plan, by garment id. */
  garmentImageIds: Record<string, string>;
  /** One key per check attempt (≤ 40 chars). */
  runKey: string;
  /** Reservation ticket from POST /api/quota covering this plan. */
  ticket: string;
  /** Steps already rendered in an earlier attempt of the same check; they are reused, not re-charged. */
  previous: Record<string, StepStatus>;
};

const POLL_MS = 3000;
const TIMEOUT_MS = 150_000;

function sleep(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

/** Poll until done. Transient poll errors (429, 5xx, network) are retried; the try-on keeps running server-side. */
async function waitForResult(id: string): Promise<string> {
  const t0 = Date.now();
  for (;;) {
    await sleep(POLL_MS);
    if (Date.now() - t0 > TIMEOUT_MS) throw new ApiError("This look is taking too long. Try again in a minute.", "TIMEOUT", 504);
    let t;
    try {
      t = await getTryOn(id);
    } catch (err) {
      const transient = !(err instanceof ApiError) || err.status === 429 || err.status >= 500;
      if (transient) continue;
      throw err;
    }
    if (t.status === "success" && t.resultUrl) return t.resultUrl;
    if (t.status === "failed") throw new ApiError(t.message ?? "This look didn't render (no credit used).", "TRYON_FAILED", 422);
  }
}

/** Stable per attempt and per tree node, within the API's 8–128 [A-Za-z0-9_-] rule. */
function stepRequestKey(runKey: string, step: RenderStep, suffix: string): string {
  let h = 2166136261;
  for (const ch of step.key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return `${runKey.slice(0, 40)}_${(h >>> 0).toString(36)}${suffix}`;
}

/**
 * Execute a shared-prefix render plan. A step starts as soon as its parent's
 * image exists, so sibling branches render in parallel.
 */
export async function runPlan(plan: RenderPlan, inputs: RenderInputs, onStatus: (key: string, status: StepStatus) => void): Promise<void> {
  const promises: Record<string, Promise<{ url: string; split: boolean }>> = {};

  const tryOn = async (personImageId: string, step: RenderStep, suffix: string, ticket: string): Promise<string> => {
    const created = await startTryOn({
      personImageId,
      garmentImageId: inputs.garmentImageIds[step.garment.id],
      title: step.garment.name,
      requestKey: stepRequestKey(inputs.runKey, step, suffix),
      ticket,
    });
    return waitForResult(created.id);
  };

  const run = async (step: RenderStep, parent: { url: string; split: boolean } | null): Promise<{ url: string; split: boolean }> => {
    const prev = inputs.previous[step.key];
    if (prev?.state === "done") {
      onStatus(step.key, prev);
      return { url: prev.resultUrl, split: prev.split };
    }
    const startedAt = Date.now();
    onStatus(step.key, { state: "running", startedAt });
    try {
      let url: string;
      let split = parent?.split ?? false;
      if (parent === null) {
        url = await tryOn(inputs.personImageId, step, "", inputs.ticket);
      } else {
        try {
          const chained = await chainResult(parent.url);
          url = await tryOn(chained.id, step, "", inputs.ticket);
        } catch (err) {
          // The engine sometimes refuses an AI-generated look as the next person photo
          // (refusals are not charged). Render this layer on the shopper's own photo
          // instead — with its own one-credit reservation — and label the look as split.
          if (!(err instanceof ApiError) || (err.code !== "IMAGE_REJECTED" && err.code !== "PERSON_PHOTO_REJECTED")) throw err;
          const extra = await reserveTryOns(1);
          url = await tryOn(inputs.personImageId, step, "s", extra.ticket);
          split = true;
        }
      }
      const status: StepStatus = { state: "done", resultUrl: url, ms: Date.now() - startedAt, split };
      onStatus(step.key, status);
      return { url, split };
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError("Something went wrong. Please try again.", "INTERNAL_ERROR", 500);
      onStatus(step.key, { state: "failed", message: e.message, code: e.code });
      throw e;
    }
  };

  for (const step of plan.steps) {
    if (inputs.previous[step.key]?.state !== "done") onStatus(step.key, { state: "waiting" });
    const parent = step.parentKey === null ? Promise.resolve(null) : promises[step.parentKey];
    promises[step.key] = parent.then(
      (p) => run(step, p),
      (err: unknown) => {
        onStatus(step.key, { state: "failed", message: "Skipped because the layer below didn't render.", code: "PARENT_FAILED" });
        throw err;
      },
    );
    promises[step.key].catch(() => undefined);
  }
  await Promise.allSettled(Object.values(promises));
}

/** Try-ons a (re)run of this plan still needs, given steps already done. */
export function remainingCredits(plan: RenderPlan, previous: Record<string, StepStatus>): number {
  return plan.steps.filter((s) => previous[s.key]?.state !== "done").length;
}
