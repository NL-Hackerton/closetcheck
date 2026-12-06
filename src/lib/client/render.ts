"use client";

import type { RenderPlan, RenderStep } from "@/lib/engine/types";
import { ApiError, chainResult, getTryOn, startTryOn } from "./api";

export type StepStatus =
  | { state: "waiting" }
  | { state: "running"; startedAt: number }
  | { state: "done"; resultUrl: string; ms: number }
  | { state: "failed"; message: string; code: string };

export type RenderInputs = {
  personImageId: string;
  /** Uploaded image id for every garment in the plan, by garment id. */
  garmentImageIds: Record<string, string>;
  /** One key per click; retries of the same click reuse it so nothing is charged twice. */
  runKey: string;
};

const POLL_MS = 2500;
const TIMEOUT_MS = 150_000;

async function waitForResult(id: string): Promise<string> {
  const t0 = Date.now();
  for (;;) {
    const tick = Promise.withResolvers<void>();
    setTimeout(tick.resolve, POLL_MS);
    await tick.promise;
    const t = await getTryOn(id);
    if (t.status === "success" && t.resultUrl) return t.resultUrl;
    if (t.status === "failed") throw new ApiError(t.message ?? "This look didn't render (no credit used).", "TRYON_FAILED", 422);
    if (Date.now() - t0 > TIMEOUT_MS) throw new ApiError("This look is taking too long. Try again in a minute.", "TIMEOUT", 504);
  }
}

function stepRequestKey(runKey: string, step: RenderStep): string {
  // Stable per click and per tree node, within the API's 8–128 [A-Za-z0-9_-] rule.
  let h = 2166136261;
  for (const ch of step.key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return `${runKey}_${(h >>> 0).toString(36)}`.slice(0, 128);
}

/**
 * Execute a shared-prefix render plan. A step starts as soon as its parent's
 * image exists, so sibling branches render in parallel.
 */
export async function runPlan(
  plan: RenderPlan,
  inputs: RenderInputs,
  onStatus: (key: string, status: StepStatus) => void,
): Promise<Record<string, string>> {
  const results: Record<string, string> = {};
  const promises: Record<string, Promise<string>> = {};

  for (const step of plan.steps) onStatus(step.key, { state: "waiting" });

  const run = async (step: RenderStep): Promise<string> => {
    const personImageId =
      step.parentKey === null ? inputs.personImageId : (await chainResult(await promises[step.parentKey])).id;
    const garmentImageId = inputs.garmentImageIds[step.garment.id];
    const startedAt = Date.now();
    onStatus(step.key, { state: "running", startedAt });
    try {
      const created = await startTryOn({
        personImageId,
        garmentImageId,
        title: step.garment.name,
        requestKey: stepRequestKey(inputs.runKey, step),
      });
      const resultUrl = await waitForResult(created.id);
      results[step.key] = resultUrl;
      onStatus(step.key, { state: "done", resultUrl, ms: Date.now() - startedAt });
      return resultUrl;
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError("Something went wrong. Please try again.", "INTERNAL_ERROR", 500);
      onStatus(step.key, { state: "failed", message: e.message, code: e.code });
      throw e;
    }
  };

  for (const step of plan.steps) {
    const parent = step.parentKey === null ? Promise.resolve() : promises[step.parentKey];
    promises[step.key] = parent.then(() => run(step));
    // Children of a failed step are marked failed by their own rejection; keep siblings going.
    promises[step.key].catch(() => undefined);
  }
  await Promise.allSettled(Object.values(promises));
  return results;
}
