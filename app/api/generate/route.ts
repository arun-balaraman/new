import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { DESIGN_ENGINE, FREE_CHANGES_PER_DAY, QUOTA_TIMEZONE, SUBSCRIBER_MONTHLY_MODELS } from "@/lib/env";
import { jsonError, rateLimit, sameOrigin, clientIp, UUID_RE } from "@/lib/security";
import { startTask, meshyProblem } from "@/lib/meshy";
import { notifyDesigner } from "@/lib/designer";

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);

  if (!(await rateLimit(`gen:user:${user.id}`, 5, 600)) || !(await rateLimit(`gen:ip:${clientIp(req)}`, 20, 600)))
    return jsonError("Too many requests, try again in a few minutes", 429);

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_IMAGE_BYTES * 1.4 + 10_000) return jsonError("Image too large (max 3 MB)", 413);

  let body: { kind?: string; prompt?: string; image?: string; requestId?: string };
  try { body = await req.json(); } catch { return jsonError("Invalid request", 400); }

  const kind = body.kind === "image" ? "image" : body.kind === "text" ? "text" : null;
  if (!kind) return jsonError("Invalid request", 400);
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 600) : "";
  if (kind === "text" && prompt.length < 3) return jsonError("Describe your model (at least 3 characters)", 400);
  const requestId = kind === "text" && typeof body.requestId === "string" ? body.requestId : null;
  if (requestId && !UUID_RE.test(requestId)) return jsonError("Not found", 404);
  if (kind === "image") {
    if (typeof body.image !== "string" || !IMAGE_RE.test(body.image)) return jsonError("Upload a PNG, JPEG or WebP image", 400);
    if ((body.image.length * 3) / 4 > MAX_IMAGE_BYTES) return jsonError("Image too large (max 3 MB)", 413);
  }

  if (kind === "image" && DESIGN_ENGINE !== "meshy") return jsonError("Photo to 3D is paused for now. Describe your idea on the Your ideas page instead.", 400);

  const db = adminClient();
  // Quota is enforced inside the database in one locked transaction. A text prompt creates a new
  // design request, or a new revision of requestId (which must belong to this user).
  const { data: rows, error } = await db.rpc("reserve_design_change", {
    p_user: user.id, p_kind: kind, p_prompt: kind === "text" ? prompt : "(image)", p_request: requestId,
    p_free_daily: FREE_CHANGES_PER_DAY, p_sub_monthly_limit: SUBSCRIBER_MONTHLY_MODELS, p_tz: QUOTA_TIMEZONE,
  });
  if (error) {
    if (error.message.includes("DAILY_LIMIT"))
      return NextResponse.json({ error: `You've used your ${FREE_CHANGES_PER_DAY} free changes for today. They reset at midnight, or go unlimited for $5 AUD/month.`, upgrade: true }, { status: 402 });
    if (error.message.includes("MONTHLY_LIMIT"))
      return jsonError(`You've reached the fair-use limit of ${SUBSCRIBER_MONTHLY_MODELS} models in 30 days`, 429);
    if (error.message.includes("NO_REQUEST")) return jsonError("Not found", 404);
    console.error("reserve_design_change", error.message);
    return jsonError("Could not start generation", 500);
  }
  const row = (rows as { generation_id: string; request_id: string | null; revision: number | null }[])[0];
  const genId = row.generation_id;

  if (DESIGN_ENGINE === "claude") {
    // Queued for Claude: it stays "pending" until the designed file is uploaded via /api/designer.
    if (row.request_id && row.revision) {
      await notifyDesigner({
        type: row.revision === 1 ? "request.created" : "request.revised",
        request_id: row.request_id, revision: row.revision, customer_id: user.id,
        prompt, generation_id: genId, created_at: new Date().toISOString(),
      });
    }
    return NextResponse.json({ id: genId, requestId: row.request_id, revision: row.revision, status: "pending" });
  }

  try {
    const taskId = await startTask(kind, { prompt, imageDataUri: body.image });
    await db.from("generations").update({ provider_task_id: taskId, status: "processing" }).eq("id", genId);
    if (row.request_id && row.revision) {
      await notifyDesigner({
        type: row.revision === 1 ? "request.created" : "request.revised",
        request_id: row.request_id, revision: row.revision, customer_id: user.id,
        prompt, generation_id: genId, created_at: new Date().toISOString(),
      });
    }
    return NextResponse.json({ id: genId, requestId: row.request_id, revision: row.revision, status: "processing" });
  } catch (e) {
    console.error("meshy start:", meshyProblem(e), (e as Error).message);
    await db.from("generations").update({ status: "failed", error: meshyProblem(e) }).eq("id", genId);
    // A brand-new idea that never got designed shouldn't linger in the customer's list.
    if (row.request_id && row.revision === 1) await db.from("design_requests").delete().eq("id", row.request_id);
    return jsonError("The generator is unavailable right now. This attempt did not use up a free change.", 502);
  }
}
