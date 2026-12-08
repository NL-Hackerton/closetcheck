"use client";

import { del, get, set } from "idb-keyval";
import type { Garment, PhotoIssue } from "@/lib/engine/types";
import { uploadImage } from "./api";

/** Everything stays in this browser's IndexedDB; nothing is stored on our server. */
export type StoredPhoto = {
  blob: Blob;
  issues: PhotoIssue[];
  imageId?: string;
  expiresAt?: string;
};

export type ClosetItem = { garment: Garment; photo: StoredPhoto };

const PERSON = "cc:person";
const CLOSET = "cc:closet";

export const loadPerson = () => get<StoredPhoto>(PERSON);
export const savePerson = (p: StoredPhoto) => set(PERSON, p);
export const clearPerson = () => del(PERSON);

export async function loadCloset(): Promise<ClosetItem[]> {
  return (await get<ClosetItem[]>(CLOSET)) ?? [];
}
export const saveCloset = (items: ClosetItem[]) => set(CLOSET, items);

/** Upload a stored photo to Clothsy unless a still-valid image id exists (ids live 24 h). */
export async function ensureUploaded(photo: StoredPhoto, note: string): Promise<StoredPhoto> {
  const fresh = photo.imageId && photo.expiresAt && Date.parse(photo.expiresAt) - Date.now() > 10 * 60 * 1000;
  if (fresh) return photo;
  const up = await uploadImage(photo.blob, note);
  return { ...photo, imageId: up.id, expiresAt: up.expiresAt };
}

/** A past check, kept so shoppers can compare finds before deciding (browser only). */
export type HistoryEntry = {
  uid: string;
  at: number;
  name: string;
  price: number | null;
  kind: "buy" | "think_twice" | "skip" | "hold";
  newOutfits: number;
  duplicates: number;
  thumb: Blob;
};

const HISTORY = "cc:history";
const HISTORY_MAX = 12;

export async function loadHistory(): Promise<HistoryEntry[]> {
  return (await get<HistoryEntry[]>(HISTORY)) ?? [];
}

/** Insert or replace the entry for one listing (same uid), newest first. */
export async function recordHistory(entry: HistoryEntry): Promise<HistoryEntry[]> {
  const next = [entry, ...(await loadHistory()).filter((h) => h.uid !== entry.uid)].slice(0, HISTORY_MAX);
  await set(HISTORY, next);
  return next;
}

export async function clearHistory(): Promise<void> {
  await del(HISTORY);
}
