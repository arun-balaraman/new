import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { designerAuthorized } from "@/lib/designer";
import { clientIp, jsonError, rateLimit, UUID_RE } from "@/lib/security";

const STATUSES = ["new", "in_progress", "done"];

/** For the designer project: mark an idea in progress or done, with an optional note to the customer. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await rateLimit(`designer:ip:${clientIp(req)}`, 120, 60))) return jsonError("Slow down", 429);
  if (!designerAuthorized(req)) return jsonError("Unauthorized", 401);
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);

  let b: { status?: unknown; note?: unknown };
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }
  const patch: Record<string, string | null> = {};
  if (b.status !== undefined) {
    if (typeof b.status !== "string" || !STATUSES.includes(b.status)) return jsonError(`status must be one of ${STATUSES.join(", ")}`, 400);
    patch.designer_status = b.status;
  }
  if (b.note !== undefined) {
    if (b.note !== null && typeof b.note !== "string") return jsonError("note must be text", 400);
    patch.designer_note = b.note ? b.note.slice(0, 1000) : null;
  }
  if (!Object.keys(patch).length) return jsonError("Nothing to update", 400);

  const { data, error } = await adminClient().from("design_requests").update(patch).eq("id", id).select("id");
  if (error) return jsonError("Could not update", 500);
  if (!data?.length) return jsonError("Not found", 404);
  return NextResponse.json({ ok: true });
}
