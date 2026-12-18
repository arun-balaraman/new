import { NextResponse } from "next/server";
import { adminClient, getUser } from "@/lib/supabase-server";
import { jsonError, rateLimit, sameOrigin } from "@/lib/security";
import { estimateFromMesh, MAX_COLOURS, MAX_QUANTITY, PETG_COLOURS, quotePrint } from "@/lib/print-pricing";

// Create a 3DPAS order from an uploaded file. It waits for the slicer, which sets the real price.
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const user = await getUser();
  if (!user) return jsonError("Please sign in", 401);
  if (!(await rateLimit(`print-order:${user.id}`, 10, 3600))) return jsonError("Too many orders, try again later", 429);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }

  const path = String(b.path ?? "");
  if (!path.startsWith(`${user.id}/`) || path.includes("..") || path.split("/").length !== 2) return jsonError("Upload your file first", 400);
  const fileName = String(b.fileName ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "model";
  const colours = Array.isArray(b.colours) ? [...new Set(b.colours.map(String))] : [];
  if (!colours.length || colours.length > MAX_COLOURS || !colours.every((c) => (PETG_COLOURS as readonly string[]).includes(c)))
    return jsonError(`Pick 1 to ${MAX_COLOURS} colours`, 400);
  const quantity = Math.trunc(Number(b.quantity));
  if (!(quantity >= 1 && quantity <= MAX_QUANTITY)) return jsonError(`Quantity must be 1 to ${MAX_QUANTITY}`, 400);
  const notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 1000) : "";

  // The browser's mesh numbers only feed the "rough estimate" label. The price paid comes from slicing.
  const vol = Number(b.volume), area = Number(b.area);
  let estGrams: number | null = null, estCents: number | null = null;
  if (vol > 0 && area > 0 && vol < 1e9 && area < 1e8) {
    const e = estimateFromMesh(vol, area);
    estGrams = Math.round(e.grams * 100) / 100;
    estCents = quotePrint(e.grams, e.seconds, quantity, colours.length).total_cents;
  }

  const db = adminClient();
  const exists = await db.storage.from("print-uploads").exists(path);
  if (!exists.data) return jsonError("Upload your file first", 400);
  const { data: taken } = await db.from("print_orders").select("id").eq("file_path", path).maybeSingle();
  if (taken) return jsonError("This upload already has an order", 409);

  const { data, error } = await db.from("print_orders").insert({
    user_id: user.id, file_path: path, file_name: fileName,
    file_bytes: Number(b.bytes) > 0 ? Math.trunc(Number(b.bytes)) : null,
    colours, quantity, notes: notes || null, est_grams: estGrams, est_cents: estCents,
  }).select("id,status,created_at").single();
  if (error || !data) return jsonError("Could not save your order. Has the site owner run the 003 database update?", 500);
  return NextResponse.json(data);
}
