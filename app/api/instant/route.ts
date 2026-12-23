import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { FREE_CHANGES_PER_DAY, QUOTA_TIMEZONE, SUBSCRIBER_MONTHLY_MODELS } from "@/lib/env";
import { clientIp, jsonError, rateLimit, sameOrigin } from "@/lib/security";
import { DesignError } from "@/lib/instant/engine";
import { makeDesignZip } from "@/lib/instant/server";
import { cleanParams, toolById } from "@/lib/instant/tools";

export const maxDuration = 60;

/**
 * Save a design from an instant tool to the customer's account, finished and ready to print.
 * Body: {"tool": "name-sign", "params": {...}}. Counts as one design, like any other idea.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`instant:user:${user.id}`, 20, 600)) || !(await rateLimit(`instant:ip:${clientIp(req)}`, 60, 600)))
    return jsonError("Too many requests, try again in a few minutes", 429);
  if (Number(req.headers.get("content-length") ?? 0) > 10_000) return jsonError("Invalid request", 413);

  let body: { tool?: unknown; params?: unknown } | null;
  try { body = await req.json(); } catch { return jsonError("Invalid request", 400); }
  const tool = toolById(String(body?.tool ?? ""));
  if (!tool || !body?.params || typeof body.params !== "object") return jsonError("Invalid request", 400);
  const params = cleanParams(tool, body.params as Record<string, unknown>);

  let zip: Uint8Array;
  try { zip = await makeDesignZip(tool, params); } catch (e) {
    if (e instanceof DesignError) return jsonError(e.message, 400);
    console.error("instant build", tool.id, (e as Error).message);
    return jsonError("Could not make this design. Please try again.", 500);
  }

  // The file goes up first, so the design is never left waiting in the designer's queue.
  const db = adminClient();
  const path = `${user.id}/instant-${crypto.randomUUID()}.zip`;
  const up = await db.storage.from("models").upload(path, zip, { contentType: "application/zip" });
  if (up.error) { console.error("instant upload", up.error.message); return jsonError("Could not save your design. Please try again.", 500); }

  const { data: rows, error } = await db.rpc("reserve_design_change", {
    p_user: user.id, p_kind: "text", p_prompt: tool.describe(params).slice(0, 600), p_request: null,
    p_free_daily: FREE_CHANGES_PER_DAY, p_sub_monthly_limit: SUBSCRIBER_MONTHLY_MODELS, p_tz: QUOTA_TIMEZONE,
  });
  if (error) {
    await db.storage.from("models").remove([path]);
    if (error.message.includes("DAILY_LIMIT"))
      return NextResponse.json({ error: `You've saved your ${FREE_CHANGES_PER_DAY} free designs for today. They reset at midnight, or go unlimited for $5 AUD/month.`, upgrade: true }, { status: 402 });
    if (error.message.includes("MONTHLY_LIMIT")) return jsonError(`You've reached the fair-use limit of ${SUBSCRIBER_MONTHLY_MODELS} models in 30 days`, 429);
    console.error("instant reserve", error.message);
    return jsonError("Could not save your design. Please try again.", 500);
  }
  const row = (rows as { generation_id: string; request_id: string }[])[0];
  const done = await db.from("generations").update({ status: "succeeded", model_path: path }).eq("id", row.generation_id);
  if (done.error) {
    console.error("instant finish", done.error.message);
    // Removes the version too, so it doesn't use up one of today's designs.
    await db.from("design_requests").delete().eq("id", row.request_id);
    await db.storage.from("models").remove([path]);
    return jsonError("Could not save your design. Please try again.", 500);
  }
  await db.from("design_requests").update({ designer_status: "done", designer_note: tool.advice.slice(0, 1000) }).eq("id", row.request_id);
  return NextResponse.json({ requestId: row.request_id });
}
