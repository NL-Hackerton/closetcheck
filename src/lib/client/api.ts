"use client";

/** One line in the session's API inspector. */
export type CallLog = { at: number; method: string; path: string; status: number; ms: number; note?: string };

const listeners = new Set<(log: CallLog[]) => void>();
let logs: CallLog[] = [];

export function subscribeCalls(fn: (log: CallLog[]) => void): () => void {
  listeners.add(fn);
  fn(logs);
  return () => listeners.delete(fn);
}

function record(entry: CallLog) {
  logs = [...logs.slice(-49), entry];
  for (const fn of listeners) fn(logs);
}

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(method: string, path: string, init: RequestInit, note?: string): Promise<T> {
  const t0 = performance.now();
  const res = await fetch(path, { ...init, method });
  const ms = Math.round(performance.now() - t0);
  record({ at: Date.now(), method, path: path.replace(/[0-9a-f-]{36}$/, ":id"), status: res.status, ms, note });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) throw new ApiError(body.error ?? "Request failed", body.code ?? "INTERNAL_ERROR", res.status);
  return body;
}

export type Uploaded = { id: string; expiresAt: string };

export function uploadImage(blob: Blob, note: string): Promise<Uploaded> {
  const form = new FormData();
  form.append("file", blob, "photo.jpg");
  return call<Uploaded>("POST", "/api/upload", { body: form }, note);
}

export function chainResult(resultUrl: string): Promise<Uploaded> {
  return call<Uploaded>(
    "POST",
    "/api/upload",
    { body: JSON.stringify({ resultUrl }), headers: { "content-type": "application/json" } },
    "re-upload result (original bytes)",
  );
}

export function startTryOn(params: {
  personImageId: string;
  garmentImageId: string;
  title: string;
  requestKey: string;
  ticket: string;
}): Promise<{ id: string; status: string }> {
  return call(
    "POST",
    "/api/tryon",
    { body: JSON.stringify({ ...params, consent: true }), headers: { "content-type": "application/json" } },
    params.title,
  );
}

export type TryOnState = { id: string; status: "pending" | "success" | "failed"; resultUrl: string | null; message: string | null };

export function getTryOn(id: string): Promise<TryOnState> {
  return call<TryOnState>("GET", `/api/tryon/${id}`, {}, "poll");
}

export function getQuota(): Promise<{ remainingForVisitor: number; liveAvailable: boolean }> {
  return call("GET", "/api/quota", {});
}

export function reserveTryOns(count: number): Promise<{ ticket: string; count: number }> {
  return call("POST", "/api/quota", { body: JSON.stringify({ count }), headers: { "content-type": "application/json" } }, `reserve ${count} try-ons`);
}
