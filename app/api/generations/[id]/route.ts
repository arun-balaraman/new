import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { jsonError, rateLimit, UUID_RE } from "@/lib/security";
import { getTask, isTrustedAssetUrl } from "@/lib/meshy";

const MAX_MODEL_BYTES = 100 * 1024 * 1024;

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`poll:${user.id}`, 60, 60))) return jsonError("Slow down", 429);

  const db = adminClient();
  const { data: gen } = await db.from("generations").select("*").eq("id", id).eq("user_id", user.id).single();
  if (!gen) return jsonError("Not found", 404);
  if (gen.status !== "processing" || !gen.provider_task_id) return NextResponse.json({ status: gen.status });

  try {
    const task = await getTask(gen.kind, gen.provider_task_id);
    if (task.status === "FAILED" || task.status === "CANCELED" || task.status === "EXPIRED") {
      await db.from("generations").update({ status: "failed", error: "Generation failed" }).eq("id", id);
      return NextResponse.json({ status: "failed" });
    }
    if (task.status !== "SUCCEEDED") return NextResponse.json({ status: "processing" });

    const [src, ext] = task.stl ? [task.stl, "stl"] : task.obj ? [task.obj, "obj"] : [task.glb, "glb"];
    if (!src || !isTrustedAssetUrl(src)) throw new Error("untrusted model url");
    const res = await fetch(src, { cache: "no-store" });
    if (!res.ok) throw new Error(`download ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_MODEL_BYTES) throw new Error("model too large");

    const path = `${user.id}/${id}.${ext}`;
    const up = await db.storage.from("models").upload(path, buf, { contentType: "application/octet-stream", upsert: true });
    if (up.error) throw new Error(up.error.message);
    // Only flip to succeeded if still processing (avoids double work from parallel polls).
    await db.from("generations").update({ status: "succeeded", model_path: path }).eq("id", id).eq("status", "processing");
    return NextResponse.json({ status: "succeeded" });
  } catch (e) {
    console.error("poll", (e as Error).message);
    return NextResponse.json({ status: "processing" });
  }
}
