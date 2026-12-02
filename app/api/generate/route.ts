import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { FREE_MODELS, SUBSCRIBER_MONTHLY_MODELS } from "@/lib/env";
import { jsonError, rateLimit, sameOrigin, clientIp } from "@/lib/security";
import { startTask } from "@/lib/meshy";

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

  let body: { kind?: string; prompt?: string; image?: string };
  try { body = await req.json(); } catch { return jsonError("Invalid request", 400); }

  const kind = body.kind === "image" ? "image" : body.kind === "text" ? "text" : null;
  if (!kind) return jsonError("Invalid request", 400);
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 600) : "";
  if (kind === "text" && prompt.length < 3) return jsonError("Describe your model (at least 3 characters)", 400);
  if (kind === "image") {
    if (typeof body.image !== "string" || !IMAGE_RE.test(body.image)) return jsonError("Upload a PNG, JPEG or WebP image", 400);
    if ((body.image.length * 3) / 4 > MAX_IMAGE_BYTES) return jsonError("Image too large (max 3 MB)", 413);
  }

  const db = adminClient();
  // Quota is enforced inside the database in one locked transaction.
  const { data: genId, error } = await db.rpc("reserve_generation", {
    p_user: user.id, p_kind: kind, p_prompt: kind === "text" ? prompt : "(image)",
    p_free_limit: FREE_MODELS, p_sub_monthly_limit: SUBSCRIBER_MONTHLY_MODELS,
  });
  if (error) {
    if (error.message.includes("FREE_LIMIT"))
      return NextResponse.json({ error: "You've used your 3 free models. Subscribe for $2 AUD/month to keep creating.", upgrade: true }, { status: 402 });
    if (error.message.includes("MONTHLY_LIMIT"))
      return jsonError(`You've reached ${SUBSCRIBER_MONTHLY_MODELS} models this month`, 429);
    console.error("reserve_generation", error.message);
    return jsonError("Could not start generation", 500);
  }

  try {
    const taskId = await startTask(kind, { prompt, imageDataUri: body.image });
    await db.from("generations").update({ provider_task_id: taskId, status: "processing" }).eq("id", genId);
    return NextResponse.json({ id: genId });
  } catch (e) {
    console.error("meshy start", (e as Error).message);
    await db.from("generations").update({ status: "failed", error: "Generator unavailable" }).eq("id", genId);
    return jsonError("The generator is unavailable right now. This attempt did not use up a free model.", 502);
  }
}
