import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { jsonError, rateLimit, UUID_RE } from "@/lib/security";

/**
 * A short-lived link the 3D viewer uses to load a finished design in the browser.
 * Only the owner of the design gets one. Returns { url, ext }.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`view:${user.id}`, 60, 600))) return jsonError("Too many requests, try later", 429);

  const db = adminClient();
  const { data: gen } = await db.from("generations").select("model_path,status")
    .eq("id", id).eq("user_id", user.id).single();
  if (!gen || gen.status !== "succeeded" || !gen.model_path) return jsonError("Not found", 404);

  const { data, error } = await db.storage.from("models").createSignedUrl(gen.model_path, 600);
  if (error || !data) return jsonError("Could not open the design", 500);
  const ext = gen.model_path.split(".").pop()?.toLowerCase() ?? "";
  return NextResponse.json({ url: data.signedUrl, ext }, { headers: { "Cache-Control": "no-store" } });
}
