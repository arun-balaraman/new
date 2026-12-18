import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { slicerAuthorized } from "@/lib/designer";
import { clientIp, jsonError, rateLimit, UUID_RE } from "@/lib/security";
import { quotePrint } from "@/lib/print-pricing";

/**
 * The slicer reports back on one order. Body is one of:
 *   {"grams": 42.1, "seconds": 7380, "plates": 1, "note": "optional"}  -> server prices it, customer sees the quote
 *     (allowed while the order is quoting or review, so a person can also quote a review order by hand)
 *   {"review": true, "note": "why"}                                     -> a person needs to look (customer is told)
 *   {"status": "printing" | "ready" | "shipped", "note": "optional"}    -> progress on a paid order
 * grams and seconds are for ONE copy, straight from the slicer.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await rateLimit(`slicer:ip:${clientIp(req)}`, 120, 60))) return jsonError("Slow down", 429);
  if (!slicerAuthorized(req)) return jsonError("Unauthorized", 401);
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return jsonError("Not found", 404);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }

  const db = adminClient();
  const { data: order } = await db.from("print_orders").select("id,status,quantity,colours").eq("id", id).single();
  if (!order) return jsonError("Not found", 404);
  const note = typeof b.note === "string" ? b.note.slice(0, 1000) : undefined;
  const now = new Date().toISOString();
  const withNote = note !== undefined ? { shop_note: note } : {};

  let update: Record<string, unknown>;
  if (b.grams !== undefined || b.seconds !== undefined) {
    // Not once quoted: the customer may already have a checkout open at that price.
    if (!["quoting", "review"].includes(order.status)) return jsonError(`Order is ${order.status}; it can't be re-quoted`, 409);
    const grams = Number(b.grams), seconds = Number(b.seconds);
    if (!(grams > 0 && grams < 20000 && seconds > 0 && seconds < 30 * 86400)) return jsonError("grams and seconds must be positive numbers", 400);
    const q = quotePrint(grams, seconds, order.quantity, (order.colours as string[]).length);
    update = {
      status: "quoted", sliced_grams: Math.round(grams * 100) / 100, sliced_seconds: Math.round(seconds),
      plates: Number(b.plates) > 0 ? Math.trunc(Number(b.plates)) : null,
      price_cents: q.total_cents, price_breakdown: q, quoted_at: now, ...withNote,
    };
  } else if (b.review === true) {
    if (!["quoting", "quoted"].includes(order.status)) return jsonError(`Order is ${order.status}`, 409);
    update = { status: "review", ...withNote };
  } else if (typeof b.status === "string" && ["printing", "ready", "shipped"].includes(b.status)) {
    if (!["paid", "printing", "ready"].includes(order.status)) return jsonError("Only paid orders can move to printing, ready or shipped", 409);
    update = { status: b.status, ...withNote };
  } else return jsonError("Send grams and seconds, review, or a status", 400);

  const { data, error } = await db.from("print_orders").update({ ...update, updated_at: now }).eq("id", id)
    .select("id,status,price_cents,price_breakdown").single();
  if (error) return jsonError("Could not save", 500);
  return NextResponse.json(data);
}
