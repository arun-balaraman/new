import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { designerAuthorized } from "@/lib/designer";
import { clientIp, jsonError, rateLimit } from "@/lib/security";

/**
 * For the 3D model designer project: every customer idea and all of its revisions,
 * newest change last. Poll with ?since=<updated_at of the last request you saw>.
 */
export async function GET(req: Request) {
  if (!(await rateLimit(`designer:ip:${clientIp(req)}`, 120, 60))) return jsonError("Slow down", 429);
  if (!designerAuthorized(req)) return jsonError("Unauthorized", 401);

  const q = new URL(req.url).searchParams;
  const since = q.get("since");
  const limit = Math.min(Math.max(Number(q.get("limit")) || 100, 1), 500);
  if (since && Number.isNaN(Date.parse(since))) return jsonError("since must be an ISO date", 400);

  let query = adminClient().from("design_requests")
    .select("id,user_id,title,latest_prompt,revision_count,designer_status,designer_note,created_at,updated_at,generations(id,revision,prompt,status,created_at)")
    .order("updated_at", { ascending: true }).limit(limit);
  if (since) query = query.gt("updated_at", new Date(since).toISOString());
  const { data, error } = await query;
  if (error) return jsonError("Could not load requests", 500);

  const requests = (data ?? []).map(({ user_id, generations, ...r }) => ({
    ...r,
    customer_id: user_id,
    revisions: ((generations ?? []) as { revision: number | null }[]).sort((a, b) => (a.revision ?? 0) - (b.revision ?? 0)),
  }));
  return NextResponse.json({ requests });
}
