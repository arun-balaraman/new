import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { jsonError, rateLimit, UUID_RE } from "@/lib/security";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`dl:${user.id}`, 30, 600))) return jsonError("Too many downloads, try later", 429);

  const db = adminClient();
  const { data: gen } = await db.from("generations").select("model_path,status")
    .eq("id", id).eq("user_id", user.id).single();
  if (!gen || gen.status !== "succeeded" || !gen.model_path) return jsonError("Not found", 404);

  const { data, error } = await db.storage.from("models").createSignedUrl(gen.model_path, 60, { download: true });
  if (error || !data) return jsonError("Could not create download link", 500);
  return NextResponse.redirect(data.signedUrl, 303);
}
