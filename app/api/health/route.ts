import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getBalance, meshyProblem } from "@/lib/meshy";
import { DESIGN_ENGINE } from "@/lib/env";

export const dynamic = "force-dynamic";

const REQUIRED = [
  "NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY",
  "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_SUBSCRIPTION_PRICE_ID",
  ...(DESIGN_ENGINE === "meshy" ? ["MESHY_API_KEY"] : []),
];

/**
 * Setup check for the site owner. Shows only yes/no for each setup step, never any values.
 */
export async function GET(req: Request) {
  const env = Object.fromEntries(REQUIRED.map((k) => [k, Boolean(process.env[k])]));
  const optional = { DESIGNER_API_KEY: (process.env.DESIGNER_API_KEY ?? "").length >= 24 };

  const database: Record<string, string> = {};
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    database.status = "skipped: Supabase variables missing";
  } else {
    try {
      const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const check = async (table: string) => {
        const { error } = await db.from(table).select("*", { head: true, count: "exact" }).limit(1);
        return error ? `missing (${error.code ?? "error"})` : "ok";
      };
      database["schema.sql"] = await check("profiles");
      database["002_ideas_and_daily_models.sql"] = await check("design_requests") === "ok" && await check("daily_models") === "ok" ? "ok" : "not run yet";
    } catch {
      database.status = "could not connect: check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY";
    }
  }

  // Can we actually make models? Checks the key and credits without starting a task.
  let meshy = DESIGN_ENGINE === "meshy" ? "skipped: MESHY_API_KEY missing" : "ok (not used: ideas are designed by Claude)";
  if (DESIGN_ENGINE === "meshy" && process.env.MESHY_API_KEY) {
    try { const credits = await getBalance(); meshy = Number.isFinite(credits) ? `ok (${credits} credits left)` : "ok"; }
    catch (e) { meshy = meshyProblem(e); }
  }

  // NEXT_PUBLIC_SITE_URL is used for Stripe return links, so it should be the address people visit.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  let siteUrlMatchesThisAddress = false;
  try { siteUrlMatchesThisAddress = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").host === host; } catch { /* unset */ }

  const ok = Object.values(env).every(Boolean) && Object.values(database).every((v) => v === "ok") && meshy.startsWith("ok");
  return NextResponse.json({ ok, designEngine: DESIGN_ENGINE, env, siteUrlMatchesThisAddress, meshy, optional, database }, { headers: { "Cache-Control": "no-store" } });
}
