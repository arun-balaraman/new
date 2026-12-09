import "server-only";
import { NextResponse } from "next/server";
import { adminClient } from "./supabase-server";

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/** Origins this deployment is served from: the configured site URL, Vercel's own URLs, and the request's host. */
function allowedOrigins(req: Request): Set<string> {
  const set = new Set<string>();
  const add = (u: string | undefined, proto = "https") => {
    if (!u) return;
    try { set.add(new URL(u.includes("://") ? u : `${proto}://${u}`).origin); } catch { /* ignore */ }
  };
  add(process.env.NEXT_PUBLIC_SITE_URL);
  add(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  add(process.env.VERCEL_BRANCH_URL);
  add(process.env.VERCEL_URL);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  add(host ?? undefined, proto.split(",")[0].trim());
  return set;
}

/**
 * CSRF defence for state-changing requests: the browser's Origin must be this site.
 * A cross-site attacker's page always sends its own Origin, so matching our own host is safe,
 * and it keeps working on custom domains even if NEXT_PUBLIC_SITE_URL is set to another URL.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  if (process.env.NODE_ENV !== "production" && origin.startsWith("http://localhost")) return true;
  return allowedOrigins(req).has(origin);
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
