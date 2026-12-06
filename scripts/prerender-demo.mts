/**
 * Pre-render the "3-second demo" looks with the real Clothsy API.
 * Usage: CLOTHSY_API_KEY=... pnpm tsx scripts/prerender-demo.mts
 * Results are saved byte-for-byte (the embedded AI label is preserved).
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Clothsy } from "clothsy-ai";
import { PERSONAS, demoRenderKey } from "../src/lib/demo";
import { planRenders } from "../src/lib/engine/planner";
import { decide } from "../src/lib/engine/verdict";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "public/demo/renders");
const mapFile = path.join(root, "src/lib/demo-renders.json");

const clothsy = new Clothsy();
const renders: Record<string, { url: string; split: boolean }> = JSON.parse(await readFile(mapFile, "utf8"));
await mkdir(outDir, { recursive: true });

async function upload(publicPath: string) {
  const bytes = await readFile(path.join(root, "public", publicPath));
  return (await clothsy.images.upload(bytes, { contentType: "image/jpeg" })).id;
}

for (const persona of PERSONAS) {
  const personId = await upload(persona.photo);
  for (const item of persona.listings) {
    const verdict = decide(item, persona.closet);
    const plan = planRenders(verdict.newOutfits);
    if (plan.credits === 0) continue;
    const garmentIds: Record<string, string> = {};
    for (const step of plan.steps) {
      const image = step.garment.id === item.id ? item.image : persona.closet.find((g) => g.id === step.garment.id)!.image;
      garmentIds[step.garment.id] ??= await upload(image);
    }
    const resultBytes: Record<string, Uint8Array> = {};
    for (const step of plan.steps) {
      const key = demoRenderKey(persona.id, step.key);
      if (renders[key]) {
        resultBytes[step.key] = await readFile(path.join(root, "public", renders[key].url));
        continue;
      }
      if (step.parentKey !== null && !resultBytes[step.parentKey]) continue;
      const render = async (person: string) => {
        const created = await clothsy.tryons.create({
          person: { imageId: person },
          garment: { imageId: garmentIds[step.garment.id] },
          title: step.garment.name,
          consent: true,
          idempotencyKey: `demo_${randomUUID()}`,
        });
        return clothsy.tryons.waitFor(created.id);
      };
      const t0 = Date.now();
      let split = step.parentKey !== null && renders[demoRenderKey(persona.id, step.parentKey)]?.split === true;
      let done;
      if (step.parentKey === null) {
        done = await render(personId);
      } else {
        try {
          done = await render((await clothsy.images.upload(resultBytes[step.parentKey], { contentType: "image/jpeg" })).id);
        } catch (err) {
          // Same fallback as the app: render this layer on the original photo and mark the look as split.
          if (!(err instanceof Error && "code" in err && (err.code === "IMAGE_REJECTED" || err.code === "PERSON_PHOTO_REJECTED"))) throw err;
          console.log(`${key}: chained photo refused, rendering on the original photo`);
          done = await render(personId);
          split = true;
        }
      }
      const res = await fetch(done.resultUrl);
      const bytes = new Uint8Array(await res.arrayBuffer());
      resultBytes[step.key] = bytes;
      const file = `${persona.id}-${createHash("sha1").update(step.key).digest("hex").slice(0, 10)}.jpg`;
      await writeFile(path.join(outDir, file), bytes);
      renders[key] = { url: `/demo/renders/${file}`, split };
      await writeFile(mapFile, JSON.stringify(renders, null, 2) + "\n");
      console.log(`${key} -> ${file} (${Math.round((Date.now() - t0) / 1000)}s)`);
    }
  }
}
console.log("credits left:", await clothsy.account.credits());
