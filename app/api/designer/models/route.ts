import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { adminClient } from "@/lib/supabase-server";
import { designerAuthorized } from "@/lib/designer";
import { clientIp, jsonError, rateLimit, UUID_RE } from "@/lib/security";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REF_RE = /^[A-Za-z0-9._:-]{1,120}$/;

/**
 * For the designer project: publish one of today's models to the home page gallery.
 * multipart/form-data fields: image (PNG/JPEG/WebP, max 5 MB, required), title (required),
 * description, made_on (YYYY-MM-DD, default today), source_ref (your id; re-sending it updates
 * the same entry), product_id (a store product to link "Buy print file" to).
 */
export async function POST(req: Request) {
  if (!(await rateLimit(`designer:ip:${clientIp(req)}`, 120, 60))) return jsonError("Slow down", 429);
  if (!designerAuthorized(req)) return jsonError("Unauthorized", 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES + 50_000) return jsonError("Image too large (max 5 MB)", 413);

  let form: FormData;
  try { form = await req.formData(); } catch { return jsonError("Send multipart/form-data", 400); }
  const str = (k: string) => { const v = form.get(k); return typeof v === "string" ? v.trim() : ""; };

  const title = str("title").slice(0, 120);
  const description = str("description").slice(0, 2000) || null;
  const madeOn = str("made_on") || null;
  const sourceRef = str("source_ref") || null;
  const productId = str("product_id") || null;
  const image = form.get("image");

  if (!title) return jsonError("title is required", 400);
  if (madeOn && (!DATE_RE.test(madeOn) || Number.isNaN(Date.parse(madeOn)))) return jsonError("made_on must be YYYY-MM-DD", 400);
  if (sourceRef && !REF_RE.test(sourceRef)) return jsonError("source_ref may only use letters, digits and . _ : -", 400);
  if (productId && !UUID_RE.test(productId)) return jsonError("product_id must be a store product id", 400);
  if (!(image instanceof File) || !TYPES[image.type]) return jsonError("image must be a PNG, JPEG or WebP file", 400);
  if (image.size > MAX_IMAGE_BYTES) return jsonError("Image too large (max 5 MB)", 413);

  const db = adminClient();
  const path = `daily/${randomUUID()}.${TYPES[image.type]}`; // never use the uploaded filename
  const up = await db.storage.from("previews").upload(path, Buffer.from(await image.arrayBuffer()), { contentType: image.type });
  if (up.error) return jsonError("Could not store image", 500);

  const row: Record<string, unknown> = { title, description, preview_path: path, product_id: productId, published: true };
  if (madeOn) row.made_on = madeOn;
  if (sourceRef) row.source_ref = sourceRef;

  const { data: old } = sourceRef
    ? await db.from("daily_models").select("preview_path").eq("source_ref", sourceRef).maybeSingle()
    : { data: null };
  const { data, error } = sourceRef
    ? await db.from("daily_models").upsert(row, { onConflict: "source_ref" }).select("id").single()
    : await db.from("daily_models").insert(row).select("id").single();
  if (error) {
    await db.storage.from("previews").remove([path]);
    return jsonError(error.message.includes("product") ? "Unknown product_id" : "Could not save model", 400);
  }
  if (old?.preview_path && old.preview_path !== path) await db.storage.from("previews").remove([old.preview_path]);
  return NextResponse.json({ id: data.id });
}

/** Hide a gallery entry: DELETE /api/designer/models?id=<id> or ?source_ref=<ref>. */
export async function DELETE(req: Request) {
  if (!(await rateLimit(`designer:ip:${clientIp(req)}`, 120, 60))) return jsonError("Slow down", 429);
  if (!designerAuthorized(req)) return jsonError("Unauthorized", 401);
  const q = new URL(req.url).searchParams;
  const id = q.get("id"), ref = q.get("source_ref");
  let query = adminClient().from("daily_models").update({ published: false });
  if (id && UUID_RE.test(id)) query = query.eq("id", id);
  else if (ref && REF_RE.test(ref)) query = query.eq("source_ref", ref);
  else return jsonError("Give id or source_ref", 400);
  const { data, error } = await query.select("id");
  if (error) return jsonError("Could not update", 500);
  if (!data?.length) return jsonError("Not found", 404);
  return NextResponse.json({ ok: true });
}
