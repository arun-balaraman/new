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
  const { data: purchase } = await db.from("purchases").select("id").eq("user_id", user.id).eq("product_id", id).maybeSingle();
  if (!purchase) return jsonError("You haven't bought this file", 403);
  const { data: product } = await db.from("products").select("file_path").eq("id", id).single();
  if (!product) return jsonError("Not found", 404);

  // Short-lived signed link: sharing it is useless after 60 seconds.
  const { data, error } = await db.storage.from("products").createSignedUrl(product.file_path, 60, { download: true });
  if (error || !data) return jsonError("Could not create download link", 500);
  return NextResponse.redirect(data.signedUrl, 303);
}
