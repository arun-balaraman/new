import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase-server";
import { requireAdmin } from "@/lib/admin";
import { jsonError, sameOrigin, UUID_RE } from "@/lib/security";

const PATH_RE = /^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  if (!(await requireAdmin())) return jsonError("Forbidden", 403);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }

  const title = String(b.title ?? "").trim().slice(0, 120);
  const description = String(b.description ?? "").trim().slice(0, 2000);
  const price = Math.round(Number(b.priceAud ?? 2) * 100);
  const filePath = String(b.filePath ?? "");
  const previewPath = b.previewPath ? String(b.previewPath) : null;
  if (!title) return jsonError("Title required", 400);
  if (!Number.isFinite(price) || price < 50 || price > 100000) return jsonError("Price must be between $0.50 and $1000", 400);
  if (!PATH_RE.test(filePath) || (previewPath && !PATH_RE.test(previewPath))) return jsonError("Bad file path", 400);

  const db = adminClient();
  const exists = await db.storage.from("products").exists(filePath);
  if (!exists.data) return jsonError("Upload the file first", 400);

  const { data, error } = await db.from("products").insert({
    title, description, price_cents: price, currency: "aud", file_path: filePath, preview_path: previewPath, published: b.published !== false,
  }).select("id").single();
  if (error) return jsonError("Could not save product", 500);
  return NextResponse.json({ id: data.id });
}

export async function PATCH(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  if (!(await requireAdmin())) return jsonError("Forbidden", 403);
  let b: { id?: string; published?: boolean };
  try { b = await req.json(); } catch { return jsonError("Invalid request", 400); }
  if (!b.id || !UUID_RE.test(b.id) || typeof b.published !== "boolean") return jsonError("Invalid request", 400);
  const { error } = await adminClient().from("products").update({ published: b.published }).eq("id", b.id);
  if (error) return jsonError("Could not update", 500);
  return NextResponse.json({ ok: true });
}
