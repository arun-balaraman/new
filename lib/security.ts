import "server-only";
import { NextResponse } from "next/server";
import { adminClient } from "./supabase-server";
import { serverEnv } from "./env";

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/** CSRF defence for state-changing requests: Origin must be our own site. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const allowed = new URL(serverEnv.siteUrl).origin;
    return origin === allowed || (process.env.NODE_ENV !== "production" && origin.startsWith("http://localhost"));
  } catch { return false; }
}

export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

/** Returns true if the request is allowed. Fails closed if the DB call errors. */
export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await adminClient().rpc("hit_rate_limit", {
    p_key: key, p_max: max, p_window_seconds: windowSeconds,
  });
  if (error) { console.error("rate limit error", error.message); return false; }
  return data === true;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
