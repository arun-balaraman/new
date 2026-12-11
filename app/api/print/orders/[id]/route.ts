import { NextResponse } from "next/server";
import { adminClient, getUser, userClient } from "@/lib/supabase-server";
import { jsonError, sameOrigin, UUID_RE } from "@/lib/security";

const FIELDS = "id,file_name,colours,quantity,notes,est_grams,est_cents,status,sliced_grams,sliced_seconds,plates,shop_note,price_cents,price_breakdown,quoted_at,paid_at,created_at,updated_at";

// The customer's own order (RLS), for the page to refresh its status.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);
  if (!(await getUser())) return jsonError("Please sign in", 401);
  const { data } = await (await userClient()).from("print_orders").select(FIELDS).eq("id", id).maybeSingle();
  if (!data) return jsonError("Not found", 404);
  return NextResponse.json(data);
}

// Cancel an order that hasn't been paid for.
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  const { data, error } = await adminClient().from("print_orders")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", id).eq("user_id", user.id).in("status", ["quoting", "review", "quoted"]).select("id").maybeSingle();
  if (error) return jsonError("Could not cancel", 500);
  if (!data) return jsonError("This order can't be cancelled here. Contact us.", 409);
  return NextResponse.json({ status: "cancelled" });
}
