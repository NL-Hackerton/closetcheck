"use client";

import { Camera, Link2, Loader2, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { GarmentTile, OutfitBoard, OutfitResults, RenderTimeline, ShareVerdict, VerdictCard } from "@/components/check-view";
import { getQuota, reserveTryOns } from "@/lib/client/api";
import { dominantColor, photoIssues, prepareImage } from "@/lib/client/image";
import { remainingCredits, runPlan, type StepStatus } from "@/lib/client/render";
import {
  type ClosetItem,
  clearHistory,
  ensureUploaded,
  type HistoryEntry,
  loadCloset,
  loadHistory,
  loadPerson,
  recordHistory,
  saveCloset,
  savePerson,
  type StoredPhoto,
} from "@/lib/client/store";
import { PERSONAS } from "@/lib/demo";
import { planRenders } from "@/lib/engine/planner";
import type { Candidate, Category, Formality, Garment, PhotoIssue } from "@/lib/engine/types";
import { decide } from "@/lib/engine/verdict";

const CATEGORIES: Array<{ value: Category | "other"; label: string }> = [
  { value: "top", label: "Top" },
  { value: "bottom", label: "Bottom" },
  { value: "dress", label: "Dress" },
  { value: "outerwear", label: "Outer layer" },
  { value: "other", label: "Shoes / bag / other" },
];
const FORMALITY: Array<{ value: Formality; label: string }> = [
  { value: 1, label: "Casual" },
  { value: 2, label: "Smart casual" },
  { value: 3, label: "Dressy" },
];
const ISSUE_TEXT: Record<PhotoIssue, string> = {
  low_resolution: "low resolution",
  too_dark: "too dark",
  too_bright: "overexposed",
  blurry: "blurry",
  not_portrait: "not a full-length portrait",
};

type Draft = { photo: StoredPhoto; color: Garment["color"] };
/** `uid` changes with every new listing photo, so render keys of different listings never collide. */
type CandidateDraft = Draft & { uid: string; name: string; category: Category | "other"; formality: Formality; price: string; patterned?: boolean };

async function analyse(file: Blob, kind: "person" | "garment"): Promise<Draft> {
  const { blob, bitmap } = await prepareImage(file);
  const issues = photoIssues(bitmap, kind);
  const color = dominantColor(bitmap);
  bitmap.close();
  return { photo: { blob, issues }, color };
}

/** Object URLs created and revoked inside one effect (safe under Strict Mode double-invocation). */
function useObjectUrls(blobs: Blob[]): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const next = blobs.map((b) => URL.createObjectURL(b));
    // Object URLs are an external resource: create and revoke them in the same effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrls(next);
    return () => next.forEach((u) => URL.revokeObjectURL(u));
  }, [blobs]);
  return urls;
}

export function CheckApp() {
  const [person, setPerson] = useState<StoredPhoto>();
  const [closet, setCloset] = useState<ClosetItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [consent, setConsent] = useState(false);
  const [candidate, setCandidate] = useState<CandidateDraft>();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Record<string, StepStatus>>({});
  const [quota, setQuota] = useState<{ remainingForVisitor: number; liveAvailable: boolean } | null>(null);
  const personBlobs = useMemo(() => (person ? [person.blob] : []), [person]);
  const [personUrl] = useObjectUrls(personBlobs);
  const candidateBlob = candidate?.photo.blob;
  const candidateBlobs = useMemo(() => (candidateBlob ? [candidateBlob] : []), [candidateBlob]);
  const [candidateUrl] = useObjectUrls(candidateBlobs);
  const generation = useRef(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    (async () => {
      const [p, c, h] = await Promise.all([loadPerson(), loadCloset(), loadHistory()]);
      setHistory(h);
      setPerson(p);
      setCloset(c);
      if (p) setConsent(true);
      setLoaded(true);
    })();
    getQuota().then(setQuota, () => setQuota(null));
  }, []);

  const closetBlobs = useMemo(() => closet.map((c) => c.photo.blob), [closet]);
  const closetUrls = useObjectUrls(closetBlobs);

  /** Apply a closet change to the latest state and persist exactly what is shown. */
  const updateCloset = (fn: (prev: ClosetItem[]) => ClosetItem[]) =>
    setCloset((prev) => {
      const next = fn(prev);
      void saveCloset(next);
      return next;
    });

  const guard = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const onPersonFile = (file: File) =>
    guard("Checking your photo…", async () => {
      const d = await analyse(file, "person");
      await savePerson(d.photo);
      setPerson(d.photo);
    });

  /** Demo shoppers are AI-generated fictional adults, so judges can try the live flow without their own photo. */
  const loadDemoPhoto = (url: string) =>
    guard("Loading demo photo…", async () => {
      const d = await analyse(await (await fetch(url)).blob(), "person");
      await savePerson(d.photo);
      setPerson(d.photo);
    });

  const loadSampleCloset = (personaId: string) =>
    guard("Loading sample closet…", async () => {
      const persona = PERSONAS.find((p) => p.id === personaId)!;
      const items: ClosetItem[] = [];
      for (const g of persona.closet) {
        const blob = await (await fetch(g.image)).blob();
        items.push({ garment: { id: g.id, name: g.name, category: g.category, formality: g.formality, color: g.color }, photo: { blob, issues: [] } });
      }
      updateCloset(() => items);
    });

  const addClosetItem = (file: File, name: string, category: Category, formality: Formality, patterned: boolean) =>
    guard("Reading the garment…", async () => {
      const d = await analyse(file, "garment");
      const item: ClosetItem = {
        garment: { id: `own-${crypto.randomUUID().slice(0, 8)}`, name: name || "My piece", category, formality, color: d.color, patterned },
        photo: d.photo,
      };
      updateCloset((prev) => [...prev, item]);
    });

  const removeClosetItem = (id: string) => updateCloset((prev) => prev.filter((c) => c.garment.id !== id));

  const setCandidateFile = (file: Blob, defaults: Partial<CandidateDraft> = {}) =>
    guard("Reading the listing photo…", async () => {
      const d = await analyse(file, "garment");
      generation.current++;
      setCandidate({ ...d, uid: crypto.randomUUID().slice(0, 8), name: "Listing item", category: "top", formality: 1, price: "", ...defaults });
      setStatuses({});
    });

  const loadListing = (link: string) =>
    guard("Reading the listing…", async () => {
      const res = await fetch(`/api/listing?url=${encodeURIComponent(link)}`);
      const info = (await res.json()) as { title?: string; price?: number | null; imageUrl?: string; error?: string };
      if (!res.ok || !info.imageUrl) throw new Error(info.error ?? "We couldn't read that listing.");
      const img = await fetch(`/api/listing?image=${encodeURIComponent(info.imageUrl)}`);
      if (!img.ok) throw new Error("That listing image couldn't be loaded. Upload a screenshot or photo instead.");
      const d = await analyse(await img.blob(), "garment");
      generation.current++;
      setCandidate({ ...d, uid: crypto.randomUUID().slice(0, 8), name: (info.title ?? "Listing item").slice(0, 80), category: "top", formality: 1, price: info.price ? String(info.price) : "" });
      setStatuses({});
    });

  const initialDone = useRef(false);
  useEffect(() => {
    // Arriving from the resale widget: /check?listing=<demo listing id>
    const initialListing = new URLSearchParams(window.location.search).get("listing");
    if (!initialListing || initialDone.current) return;
    initialDone.current = true;
    const demo = PERSONAS.flatMap((p) => p.listings).find((l) => l.id === initialListing);
    if (demo) {
      fetch(demo.image)
        .then((r) => r.blob())
        .then((b) => setCandidateFile(b, { name: demo.name, category: demo.category, formality: demo.formality, price: String(demo.price ?? "") }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const candidateGarment: Candidate | null = useMemo(() => {
    if (!candidate) return null;
    const price = Number.parseFloat(candidate.price);
    return {
      id: `candidate-${candidate.uid}`,
      name: candidate.name,
      category: candidate.category === "other" ? "top" : candidate.category,
      formality: candidate.formality,
      color: candidate.color,
      patterned: candidate.patterned === true,
      price: Number.isFinite(price) ? price : null,
      photoIssues: candidate.photo.issues,
      unsupportedKind: candidate.category === "other",
    };
  }, [candidate]);

  const verdict = useMemo(
    () => (candidateGarment ? decide(candidateGarment, closet.map((c) => c.garment)) : null),
    [candidateGarment, closet],
  );
  // Remember each listing's latest verdict so finds can be compared side by side.
  useEffect(() => {
    if (!candidate || !verdict || !candidateGarment) return;
    const t = setTimeout(() => {
      recordHistory({
        uid: candidate.uid,
        at: Date.now(),
        name: candidateGarment.name,
        price: candidateGarment.price,
        kind: verdict.kind,
        newOutfits: verdict.newOutfits.length,
        duplicates: verdict.duplicates.length,
        thumb: candidate.photo.blob,
      }).then(setHistory, () => undefined);
    }, 800);
    return () => clearTimeout(t);
  }, [candidate, candidateGarment, verdict]);
  const historyBlobs = useMemo(() => history.map((h) => h.thumb), [history]);
  const historyUrls = useObjectUrls(historyBlobs);

  const plan = useMemo(() => planRenders(verdict && verdict.kind !== "hold" ? verdict.newOutfits : []), [verdict]);

  const render = () =>
    guard("Starting try-ons…", async () => {
      if (!person || !candidate || !candidateGarment) return;
      if (!consent) throw new Error("Please confirm the consent box first.");
      const gen = generation.current;
      const up = await ensureUploaded(person, "upload shopper photo");
      if (up !== person) {
        await savePerson(up);
        setPerson(up);
      }
      const garmentImageIds: Record<string, string> = {};
      const refreshed: Record<string, StoredPhoto> = {};
      for (const step of plan.steps) {
        const id = step.garment.id;
        if (garmentImageIds[id]) continue;
        if (id === candidateGarment.id) {
          const c = await ensureUploaded(candidate.photo, "upload listing photo");
          setCandidate((prev) => (prev && prev.uid === candidate.uid ? { ...prev, photo: c } : prev));
          garmentImageIds[id] = c.imageId!;
        } else {
          const item = closet.find((c) => c.garment.id === id)!;
          const photo = await ensureUploaded(item.photo, `upload ${item.garment.name}`);
          refreshed[id] = photo;
          garmentImageIds[id] = photo.imageId!;
        }
      }
      updateCloset((prev) => prev.map((c) => (refreshed[c.garment.id] ? { ...c, photo: refreshed[c.garment.id] } : c)));
      const previous = statuses;
      const needed = remainingCredits(plan, previous);
      if (needed === 0) return;
      const { ticket } = await reserveTryOns(needed);
      setBusy(null);
      await runPlan(
        plan,
        { personImageId: up.imageId!, garmentImageIds, runKey: crypto.randomUUID().replace(/-/g, ""), ticket, previous },
        // Ignore updates from a check whose listing has since been replaced.
        (key, s) => generation.current === gen && setStatuses((prev) => ({ ...prev, [key]: s })),
      );
      getQuota().then(setQuota, () => undefined);
    });

  if (!loaded) return <p className="p-8 text-muted">Loading your closet…</p>;

  const rendering = Object.values(statuses).some((s) => s.state === "running" || s.state === "waiting");
  const liveBlocked = quota !== null && (!quota.liveAvailable || quota.remainingForVisitor < plan.credits);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="space-y-6">
        {/* Step 1 */}
        <section className="rounded-card border border-line bg-card p-5">
          <h2 className="font-semibold">1. Your photo</h2>
          <p className="mt-1 text-sm text-muted">A clear, full-length photo of just you, facing the camera. It stays in this browser.</p>
          <div className="mt-3 flex items-start gap-4">
            {personUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={personUrl} alt="Your photo" className="h-40 w-28 rounded-xl object-cover object-top" />
            ) : (
              <div className="flex h-40 w-28 items-center justify-center rounded-xl bg-paper text-muted">
                <Camera aria-hidden />
              </div>
            )}
            <div className="space-y-2 text-sm">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink px-4 py-2 font-medium">
                <Upload size={16} aria-hidden /> {person ? "Replace photo" : "Add photo"}
                <input type="file" accept="image/jpeg,image/png,image/heic,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && onPersonFile(e.target.files[0])} />
              </label>
              {person && person.issues.length > 0 && (
                <p className="text-think">Heads-up: this photo looks {person.issues.map((i) => ISSUE_TEXT[i]).join(", ")}. Results may be weaker.</p>
              )}
              {!person && (
                <p className="flex flex-wrap items-center gap-2">
                  <span className="text-muted">Or use a demo photo:</span>
                  {PERSONAS.map((p) => (
                    <button key={p.id} type="button" onClick={() => loadDemoPhoto(p.photo)} className="rounded-full bg-paper px-3 py-1 font-medium">
                      {p.name}
                    </button>
                  ))}
                </p>
              )}
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
                <span>I&apos;m an adult, this is my own photo (or I have the adult&apos;s permission), and I agree to it being processed by Clothsy AI for this try-on. Clothsy keeps API images for up to 90 days.</span>
              </label>
            </div>
          </div>
        </section>

        {/* Step 2 */}
        <section className="rounded-card border border-line bg-card p-5">
          <h2 className="font-semibold">2. Clothes you own</h2>
          <p className="mt-1 text-sm text-muted">Add 3–8 pieces (one garment per photo). We read the colour; you pick the type.</p>
          {closet.length === 0 && (
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <span className="text-muted">No time? Start from a sample closet:</span>
              {PERSONAS.map((p) => (
                <button key={p.id} type="button" onClick={() => loadSampleCloset(p.id)} className="rounded-full bg-paper px-3 py-1 font-medium">
                  {p.name}&apos;s closet
                </button>
              ))}
            </div>
          )}
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {closet.map((c, i) => (
              <div key={c.garment.id} className="relative">
                <GarmentTile garment={c.garment} image={closetUrls[i]} tag={c.garment.category === "outerwear" ? "outer" : c.garment.category} />
                <button
                  type="button"
                  onClick={() => removeClosetItem(c.garment.id)}
                  className="absolute right-1 top-1 rounded-full bg-white/90 p-1"
                  aria-label={`Remove ${c.garment.name}`}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </div>
            ))}
          </div>
          <AddGarmentForm onAdd={addClosetItem} />
        </section>

        {/* Step 3 */}
        <section className="rounded-card border border-line bg-card p-5">
          <h2 className="font-semibold">3. The item you&apos;re eyeing</h2>
          <ListingInput onLink={loadListing} onFile={(f) => setCandidateFile(f)} />
          {candidate && (
            <div className="mt-4 grid grid-cols-[96px_1fr] gap-3 text-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={candidateUrl} alt="Listing photo" className="h-24 w-24 rounded-xl bg-white object-contain" />
              <div className="grid grid-cols-2 gap-2">
                <label className="col-span-2">
                  <span className="text-xs text-muted">Name</span>
                  <input value={candidate.name} onChange={(e) => setCandidate({ ...candidate, name: e.target.value })} className="w-full rounded-lg border border-line px-2 py-1" />
                </label>
                <label>
                  <span className="text-xs text-muted">Type</span>
                  <select value={candidate.category} onChange={(e) => setCandidate({ ...candidate, category: e.target.value as CandidateDraft["category"] })} className="w-full rounded-lg border border-line px-2 py-1">
                    {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </label>
                <label>
                  <span className="text-xs text-muted">Style</span>
                  <select value={candidate.formality} onChange={(e) => setCandidate({ ...candidate, formality: Number(e.target.value) as Formality })} className="w-full rounded-lg border border-line px-2 py-1">
                    {FORMALITY.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </label>
                <label className="flex items-end gap-2 pb-1">
                  <input type="checkbox" checked={candidate.patterned === true} onChange={(e) => setCandidate({ ...candidate, patterned: e.target.checked })} />
                  <span className="text-xs">Print / pattern</span>
                </label>
                <label>
                  <span className="text-xs text-muted">Price ($)</span>
                  <input inputMode="decimal" value={candidate.price} onChange={(e) => setCandidate({ ...candidate, price: e.target.value })} className="w-full rounded-lg border border-line px-2 py-1" />
                </label>
              </div>
            </div>
          )}
        </section>
        {history.length > 0 && (
          <section className="rounded-card border border-line bg-card p-5" aria-label="Recent checks">
            <div className="flex items-center">
              <h2 className="font-semibold">Recent checks</h2>
              <button type="button" onClick={() => clearHistory().then(() => setHistory([]))} className="ml-auto text-xs text-muted underline">
                Clear
              </button>
            </div>
            <p className="mt-1 text-xs text-muted">Compare finds before you decide. Kept only in this browser.</p>
            <ul className="mt-3 space-y-2 text-sm">
              {history.map((h, i) => (
                <li key={h.uid} className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={historyUrls[i]} alt="" className="h-10 w-10 rounded-lg bg-white object-contain" />
                  <span className="min-w-0 flex-1 truncate">{h.name}{h.price !== null ? ` · $${h.price.toFixed(2)}` : ""}</span>
                  <span className="shrink-0 text-xs text-muted">{h.kind === "hold" ? "–" : `${h.newOutfits} new · ${h.duplicates} alike`}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold text-white ${{ buy: "bg-buy", think_twice: "bg-think", skip: "bg-skip", hold: "bg-hold" }[h.kind]}`}>
                    {{ buy: "Buy", think_twice: "Think twice", skip: "Skip", hold: "Hold" }[h.kind]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="space-y-4" aria-live="polite">
        {busy && (
          <p className="flex items-center gap-2 rounded-card bg-card p-4 text-sm">
            <Loader2 size={16} className="animate-spin" aria-hidden /> {busy}
          </p>
        )}
        {error && <p role="alert" className="rounded-card border border-skip/40 bg-white p-4 text-sm text-skip">{error}</p>}
        {!verdict ? (
          <div className="rounded-card border border-dashed border-line p-8 text-center text-muted">
            <Sparkles className="mx-auto mb-2" aria-hidden />
            Add your photo, a few pieces you own and the listing — the verdict appears instantly, before any try-on.
          </div>
        ) : (
          <>
            <VerdictCard verdict={verdict} price={candidateGarment?.price ?? null} />
            <div className="flex justify-end">
              <ShareVerdict verdict={verdict} itemName={candidateGarment?.name ?? "this item"} price={candidateGarment?.price ?? null} />
            </div>
            {plan.steps.length > 0 && (
              <div className="rounded-card border border-line bg-card p-5">
                <button
                  type="button"
                  disabled={!person || !consent || rendering || !!busy || liveBlocked}
                  onClick={render}
                  className="w-full rounded-full bg-ink px-5 py-3 font-semibold text-white disabled:opacity-40"
                >
                  {rendering ? "Rendering your looks…" : `See ${plan.outfits.length} look${plan.outfits.length === 1 ? "" : "s"} on me (${plan.credits} try-on${plan.credits === 1 ? "" : "s"})`}
                </button>
                <p className="mt-2 text-center text-xs text-muted">
                  {!person
                    ? "Add your photo first."
                    : !consent
                      ? "Tick the consent box first."
                      : quota && !quota.liveAvailable
                        ? "Live try-ons are paused to keep credits for judging — the demo on the home page is pre-rendered."
                        : quota
                          ? `${quota.remainingForVisitor} live try-ons left today on this device.`
                          : ""}
                </p>
              </div>
            )}
            {personUrl && Object.keys(statuses).length > 0 && (
              <>
                <OutfitResults plan={plan} statuses={statuses} personPhoto={personUrl} totalOutfits={verdict.newOutfits.length} />
                <RenderTimeline plan={plan} statuses={statuses} />
              </>
            )}
            {candidateGarment && verdict.kind !== "hold" && (
              <OutfitBoard
                outfits={verdict.newOutfits}
                highlightId={candidateGarment.id}
                imageFor={(id) => (id === candidateGarment.id ? candidateUrl : closetUrls[closet.findIndex((c) => c.garment.id === id)])}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function AddGarmentForm({ onAdd }: { onAdd: (file: File, name: string, category: Category, formality: Formality, patterned: boolean) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("top");
  const [formality, setFormality] = useState<Formality>(1);
  const [patterned, setPatterned] = useState(false);
  return (
    <form
      className="mt-4 grid grid-cols-2 gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        // Several photos of the same type can be added at once; each is named from its file unless a name is given.
        for (const f of files) onAdd(f, files.length === 1 ? name : f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "), category, formality, patterned);
        setFiles([]);
        setName("");
      }}
    >
      <label className="col-span-2 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2">
        <Upload size={16} aria-hidden /> {files.length === 0 ? "Garment photo(s) — pick several of one type at once" : files.length === 1 ? files[0].name : `${files.length} photos`}
        <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
      </label>
      <input placeholder="Name (e.g. Black jeans)" value={name} onChange={(e) => setName(e.target.value)} className="col-span-2 rounded-lg border border-line px-2 py-1.5" aria-label="Garment name" />
      <select value={category} onChange={(e) => setCategory(e.target.value as Category)} className="rounded-lg border border-line px-2 py-1.5" aria-label="Type">
        {CATEGORIES.filter((c) => c.value !== "other").map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
      <select value={formality} onChange={(e) => setFormality(Number(e.target.value) as Formality)} className="rounded-lg border border-line px-2 py-1.5" aria-label="Style">
        {FORMALITY.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
      </select>
      <label className="col-span-2 flex items-center gap-2 text-xs">
        <input type="checkbox" checked={patterned} onChange={(e) => setPatterned(e.target.checked)} /> Print / pattern (stripes, checks, florals)
      </label>
      <button type="submit" disabled={files.length === 0} className="col-span-2 inline-flex items-center justify-center gap-1 rounded-full bg-ink px-4 py-2 font-medium text-white disabled:opacity-40">
        <Plus size={16} aria-hidden /> Add
      </button>
    </form>
  );
}

function ListingInput({ onLink, onFile }: { onLink: (url: string) => void; onFile: (f: File) => void }) {
  const [link, setLink] = useState("");
  return (
    <div className="mt-3 space-y-2 text-sm">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) onLink(link.trim());
        }}
      >
        <label className="flex flex-1 items-center gap-2 rounded-lg border border-line px-3">
          <Link2 size={16} aria-hidden className="text-muted" />
          <input type="url" placeholder="Paste a listing link" value={link} onChange={(e) => setLink(e.target.value)} className="w-full py-2 outline-none" aria-label="Listing link" />
        </label>
        <button type="submit" className="rounded-full bg-ink px-4 font-medium text-white">Read</button>
      </form>
      <label className="inline-flex cursor-pointer items-center gap-2 text-muted underline">
        or upload a screenshot / photo
        <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      </label>
    </div>
  );
}
