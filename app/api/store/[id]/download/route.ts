import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { clientIp, jsonError, rateLimit, UUID_RE } from "@/lib/security";
import { STORE_FREE } from "@/lib/store";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);
  const user = await getUser();
  // Free store: anyone may download a published file, limited per IP. Paid store: only buyers.
  if (!user && !STORE_FREE) return jsonError("Please sign in", 401);
  if (!(await rateLimit(user ? `dl:${user.id}` : `dl-ip:${clientIp(req)}`, 30, 600))) return jsonError("Too many downloads, try later", 429);

  const db = adminClient();
  const { data: product } = await db.from("products").select("file_path,published").eq("id", id).maybeSingle();
  if (!product) return jsonError("Not found", 404);
  let purchased = false;
  if (user) {
    const { data: purchase } = await db.from("purchases").select("id").eq("user_id", user.id).eq("product_id", id).maybeSingle();
    purchased = !!purchase;
  }
  // Past buyers keep access to everything they paid for, even unpublished files.
  if (!purchased && !(STORE_FREE && product.published)) return jsonError(user ? "You haven't bought this file" : "Please sign in", user ? 403 : 401);

  // Short-lived signed link: sharing it is useless after 60 seconds.
  const { data, error } = await db.storage.from("products").createSignedUrl(product.file_path, 60, { download: true });
  if (error || !data) return jsonError("Could not create download link", 500);
  return NextResponse.redirect(data.signedUrl, 303);
}
