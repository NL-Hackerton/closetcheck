import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildPlan } from "@/lib/engine/planner";
import type { Garment, Outfit } from "@/lib/engine/types";
import * as apiModule from "./api";
import { ApiError } from "./api";
import { runPlan } from "./render";

const api = vi.hoisted(() => ({
  startTryOn: vi.fn(),
  getTryOn: vi.fn(),
  chainResult: vi.fn(),
  reserveTryOns: vi.fn(),
}));

vi.mock("./api", async () => {
  const actual = await vi.importActual<typeof apiModule>("./api");
  return { ...actual, ...api };
});


const g = (id: string, category: Garment["category"]): Garment => ({ id, name: id, category, formality: 1, color: { r: 0, g: 0, b: 0 } });
const look = (...garments: Garment[]): Outfit => ({ garments, score: 1, reasons: [] });

const jeans = g("jeans", "bottom");
const chinos = g("chinos", "bottom");
const shirt = g("shirt", "top");
const plan = buildPlan([look(jeans, shirt), look(chinos, shirt)]);

beforeEach(() => {
  vi.useFakeTimers();
  for (const fn of Object.values(api)) fn.mockReset();
  let n = 0;
  api.startTryOn.mockImplementation(async ({ personImageId }: { personImageId: string }) => ({ id: `t${n++}-${personImageId}`, status: "pending" }));
  api.getTryOn.mockImplementation(async (id: string) => ({ id, status: "success", resultUrl: `https://api.clothsyai.fabricvton.com/i/${id}`, message: null }));
  api.chainResult.mockImplementation(async (url: string) => ({ id: `img_from_${url.split("/").pop()}`, expiresAt: "" }));
  api.reserveTryOns.mockResolvedValue({ ticket: "extra", count: 1 });
});

async function run(previous = {}) {
  const statuses: Record<string, { state: string; split?: boolean }> = {};
  const p = runPlan(
    plan,
    { personImageId: "img_person", garmentImageIds: { jeans: "img_j", chinos: "img_c", shirt: "img_s" }, runKey: "run1", ticket: "t", previous },
    (key, s) => (statuses[key] = s),
  );
  await vi.runAllTimersAsync();
  await p;
  return statuses;
}

describe("runPlan", () => {
  it("chains each layer on the previous look and renders sibling branches", async () => {
    const statuses = await run();
    expect(Object.values(statuses).every((s) => s.state === "done" && s.split === false)).toBe(true);
    expect(api.startTryOn).toHaveBeenCalledTimes(4);
    expect(api.chainResult).toHaveBeenCalledTimes(2);
  });

  it("falls back to the original photo when a chained photo is refused, and marks the look split", async () => {
    api.startTryOn.mockImplementation(async ({ personImageId }: { personImageId: string }) => {
      if (personImageId.startsWith("img_from_")) throw new ApiError("refused", "IMAGE_REJECTED", 422);
      return { id: `t-${personImageId}-${Math.random()}`, status: "pending" };
    });
    const statuses = await run();
    expect(statuses["jeans>shirt"]).toMatchObject({ state: "done", split: true });
    expect(statuses["jeans"]).toMatchObject({ state: "done", split: false });
    expect(api.reserveTryOns).toHaveBeenCalledTimes(2);
  });

  it("keeps polling through a transient poll error", async () => {
    let calls = 0;
    api.getTryOn.mockImplementation(async (id: string) => {
      calls++;
      if (calls === 1) throw new ApiError("busy", "RATE_LIMITED", 429);
      return { id, status: "success", resultUrl: `https://api.clothsyai.fabricvton.com/i/${id}`, message: null };
    });
    const statuses = await run();
    expect(Object.values(statuses).every((s) => s.state === "done")).toBe(true);
  });

  it("reuses steps already rendered in an earlier attempt", async () => {
    const previous = { jeans: { state: "done", resultUrl: "https://api.clothsyai.fabricvton.com/i/old", ms: 1, split: false } };
    await run(previous);
    expect(api.startTryOn).toHaveBeenCalledTimes(3);
  });

  it("marks children failed when their parent fails", async () => {
    api.getTryOn.mockImplementation(async (id: string) =>
      id.includes("img_person") ? { id, status: "failed", resultUrl: null, message: "no" } : { id, status: "success", resultUrl: "x", message: null },
    );
    const statuses = await run();
    expect(statuses["jeans"].state).toBe("failed");
    expect(statuses["jeans>shirt"].state).toBe("failed");
  });
});
