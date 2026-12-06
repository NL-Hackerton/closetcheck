import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { clothsy } from "./clothsy";

const COOKIE = "cc_quota";

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer`);
  return n;
}

/** Live try-ons one device may reserve per day. */
export const VISITOR_DAILY_LIMIT = intEnv("VISITOR_DAILY_LIMIT", 6);
/** Credits kept back so the account never runs dry during judging. */
export const CREDIT_RESERVE = intEnv("CREDIT_RESERVE", 10);
/** Most try-ons one reservation covers: a 4-step plan plus one fallback re-render. */
export const MAX_RESERVATION = 5;

type Purpose = "quota" | "ticket";
type Quota = { day: string; used: number };
type Ticket = { n: number; exp: number };

function secret(): string {
  const s = process.env.QUOTA_SECRET;
  if (!s) throw new Error("QUOTA_SECRET is not set");
  return s;
}

/** Domain-separated HMAC so a quota cookie can never be replayed as a ticket. */
function sign(purpose: Purpose, payload: string): string {
  return createHmac("sha256", secret()).update(`${purpose}\0${payload}`).digest("base64url");
}

function seal(purpose: Purpose, value: object): string {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${payload}.${sign(purpose, payload)}`;
}

function open<T>(purpose: Purpose, token: string | undefined): T | null {
  const [payload, mac] = (token ?? "").split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(purpose, payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString()) as T;
  } catch {
    return null;
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function readQuota(): Promise<Quota> {
  const q = open<Quota>("quota", (await cookies()).get(COOKIE)?.value);
  const day = today();
  return q && q.day === day && Number.isInteger(q.used) ? q : { day, used: 0 };
}

async function credits(): Promise<number> {
  try {
    return await clothsy().account.credits();
  } catch {
    return 0;
  }
}

export type QuotaStatus = { remainingForVisitor: number; liveAvailable: boolean };

export async function quotaStatus(): Promise<QuotaStatus> {
  const [q, c] = await Promise.all([readQuota(), credits()]);
  return { remainingForVisitor: Math.max(0, VISITOR_DAILY_LIMIT - q.used), liveAvailable: c > CREDIT_RESERVE };
}

export type Reservation = { ticket: string; count: number };

/**
 * Reserve a whole render plan in one request (so parallel try-on calls can't race
 * the cookie) and hand back a short-lived signed ticket for /api/tryon.
 *
 * The per-device limit is a courtesy limit (a cookie can be cleared); the hard
 * guard is the account credit floor checked on every reservation and try-on.
 */
export async function reserve(count: number): Promise<Reservation | "VISITOR_LIMIT" | "CREDIT_RESERVE"> {
  const q = await readQuota();
  if (q.used + count > VISITOR_DAILY_LIMIT) return "VISITOR_LIMIT";
  if ((await credits()) - count < CREDIT_RESERVE) return "CREDIT_RESERVE";
  (await cookies()).set(COOKIE, seal("quota", { day: q.day, used: q.used + count }), {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    maxAge: 60 * 60 * 24,
    path: "/",
  });
  const ticket: Ticket = { n: count, exp: Date.now() + 10 * 60 * 1000 };
  return { ticket: seal("ticket", ticket), count };
}

/** Validate a ticket from `reserve` and that the account is still above the credit floor. */
export async function checkTicket(token: string | undefined): Promise<null | "NO_TICKET" | "CREDIT_RESERVE"> {
  const t = open<Ticket>("ticket", token);
  if (!t || typeof t.exp !== "number" || !Number.isInteger(t.n) || t.n < 1 || Date.now() > t.exp) return "NO_TICKET";
  if ((await credits()) <= CREDIT_RESERVE) return "CREDIT_RESERVE";
  return null;
}
