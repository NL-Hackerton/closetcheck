import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { clothsy } from "./clothsy";

const COOKIE = "cc_quota";
/** Live try-ons one visitor may start per day. */
export const VISITOR_DAILY_LIMIT = Number(process.env.VISITOR_DAILY_LIMIT ?? 6);
/** Credits kept back so the account never runs dry during judging. */
export const CREDIT_RESERVE = Number(process.env.CREDIT_RESERVE ?? 10);

type Quota = { day: string; used: number };

function secret(): string {
  const s = process.env.QUOTA_SECRET;
  if (!s) throw new Error("QUOTA_SECRET is not set");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function read(): Promise<Quota> {
  const raw = (await cookies()).get(COOKIE)?.value;
  const fresh = { day: today(), used: 0 };
  if (!raw) return fresh;
  const [payload, mac] = raw.split(".");
  if (!payload || !mac) return fresh;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return fresh;
  try {
    const q = JSON.parse(Buffer.from(payload, "base64url").toString()) as Quota;
    return q.day === today() ? q : fresh;
  } catch {
    return fresh;
  }
}

async function write(q: Quota): Promise<void> {
  const payload = Buffer.from(JSON.stringify(q)).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    maxAge: 60 * 60 * 24,
    path: "/",
  });
}

export type QuotaStatus = { remainingForVisitor: number; liveAvailable: boolean };

export async function quotaStatus(): Promise<QuotaStatus> {
  const q = await read();
  let credits = 0;
  try {
    credits = await clothsy().account.credits();
  } catch {
    credits = 0;
  }
  return {
    remainingForVisitor: Math.max(0, VISITOR_DAILY_LIMIT - q.used),
    liveAvailable: credits > CREDIT_RESERVE,
  };
}

export type Reservation = { ticket: string; count: number };

/**
 * Reserve a whole render plan in one request (so parallel try-on calls can't race
 * the cookie). Returns a signed ticket that /api/tryon spends one step at a time.
 */
export async function reserve(count: number): Promise<Reservation | "VISITOR_LIMIT" | "CREDIT_RESERVE"> {
  const q = await read();
  if (q.used + count > VISITOR_DAILY_LIMIT) return "VISITOR_LIMIT";
  const credits = await clothsy().account.credits();
  if (credits - count < CREDIT_RESERVE) return "CREDIT_RESERVE";
  await write({ day: q.day, used: q.used + count });
  const payload = Buffer.from(JSON.stringify({ n: count, exp: Date.now() + 15 * 60 * 1000 })).toString("base64url");
  return { ticket: `${payload}.${sign(payload)}`, count };
}

/** Check a ticket from `reserve` and that the account still has credits above the floor. */
export async function checkTicket(ticket: string | undefined): Promise<null | "NO_TICKET" | "CREDIT_RESERVE"> {
  const [payload, mac] = (ticket ?? "").split(".");
  if (!payload || !mac) return "NO_TICKET";
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "NO_TICKET";
  const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { n: number; exp: number };
  if (Date.now() > exp) return "NO_TICKET";
  const credits = await clothsy().account.credits();
  if (credits <= CREDIT_RESERVE) return "CREDIT_RESERVE";
  return null;
}
